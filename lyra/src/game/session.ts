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
 * Phase-3 plan decision 3: a hold yields **one** judgement. Its head is judged like a
 * tap on press, the verdict is held open while contact is maintained, and it is final
 * at the note's `endTimeMs` (or at release):
 *
 * - contact kept to the tail, or released inside `HOLD_TAIL_TOLERANCE_MS` → the head's
 *   tier stands;
 * - released earlier but sustained at least `HOLD_MIN_SUSTAIN_MS` → **downgraded one
 *   tier**;
 * - released sooner than that (a tap on a hold), or the run ending with it open →
 *   `miss`, which is the plan's "dropped entirely".
 *
 * The consequence for the Results card is the reason the rule matters: `judgementCounts`
 * sums to the number of notes carrying a judgement, and `result()` throws rather than
 * returning a card that does not add up. A failed run resolves fewer notes than the chart
 * holds, and that is the honest card — see `fail()` below.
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
  type Lane,
  type LaneId,
  type LaneIndex,
  type Point,
} from './geometry';
import {
  appendPointerSample,
  claimNote,
  expiryMsFor,
  isWithinWindow,
  judgementFor,
  type BreakWindow,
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
  HOLD_TAIL_TOLERANCE_MS,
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
  refoldChange,
  resolveSpawnLanes,
  type LaneChangeSpec,
  type LaneModel,
  type LaneSet,
  type RelaneableNote,
} from './lanes';
import type { DifficultyId, GameplayResult, Judgement, NoteInstance, NoteType, SongId } from './types';
import { JUDGEMENTS } from './types';

/** The run's in-flight status — the milestone's "outcome", plus the paused state. */
export type GameplayStatus = 'countdown' | 'playing' | 'cleared' | 'failed' | 'paused';

/**
 * One judged note's timing, recorded for the diagnostics overlay — phase 3, milestone 8.
 *
 * `deltaMs = inputTimeMs − note.timeMs`, so it is **signed**: negative is early, positive
 * is late. The sign is the whole point. A distribution of `|Δ|` says how wide the scatter
 * is; the *mean* of the signed values says which way the player is biased, and those are
 * different findings with different fixes (phase-3 plan decision 2: a systematic sign is
 * output latency — the Offset setting — while a wide spread is jitter).
 *
 * A note the clock auto-missed contributes nothing here: there was no input, so inventing
 * a delta for it would drag the mean toward "early" by exactly the amount the player
 * never played. That is why `resolveNote` takes the input's instant as an optional
 * argument and why this is `undefined` after an auto-miss.
 */
export type JudgedTiming = {
  readonly noteIndex: number;
  readonly type: NoteType;
  readonly judgement: Judgement;
  /** Signed: `inputTimeMs − note.timeMs`. Negative is early. */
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

/** A hold whose head has been judged and whose tail is still to come. */
export type OpenHold = {
  /** The pointer that pressed it. Only that pointer's release can resolve it early. */
  pointerId: number;
  /** The head's verdict — the tier that stands if contact is kept. */
  headJudgement: Judgement;
  /** When the press landed, song ms. Used to tell "held then dropped" from "tapped". */
  pressTimeMs: number;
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
 * Resolve the authored notes against the lane model — the session's one call into `lanes.ts`, and
 * the seam milestone 3's re-resolve goes through.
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
 * it is not a per-frame path.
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

  if (arcs.length === 0) return resolved;

  const endLanes = new Map<number, LaneId>();
  for (const arc of arcs) {
    endLanes.set(arc.index, refoldChange(arc.spec, model, config.lanes).spec.toLane);
  }

  return resolved.map(note => {
    const endLane = endLanes.get(note.index);
    // The index is the arc's own, so this cannot miss; a note that names no arc keeps its `toLane`.
    return endLane === undefined ? note : { ...note, toLane: endLane };
  });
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
 * A hold whose head was judged and whose tail is still to come cannot survive a pause.
 * Physical contact does not survive it either — the pause menu is a different screen, and
 * on a real interruption the finger is gone — so leaving the hold open would let its tail
 * resolve at `endTimeMs` as a hit nobody earned. The rule that settles it is the reducer's
 * existing early-release rule, measured at the instant the run is paused: contact is
 * treated as released *there*, so a hold paused inside the tail's tolerance keeps its
 * head tier, one paused after a real sustain is downgraded a tier, and one paused almost
 * immediately is the drop-out it is.
 *
 * The settlement can end the run: a hold resolved as a `miss` costs health, and a bar at
 * its floor fails. In that case `failed` stands and this returns it rather than a paused
 * run — a failure is not something a pause can undo.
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
  if (settled.status === 'failed') return settled;

  return { ...settled, status: 'paused', claimedPointers: {} };
}

/**
 * Resolve one open hold as released at `releaseTimeMs` — the early-release rule, factored
 * out so `releaseHold` and `pause` cannot spell the three cases differently.
 */
function releaseAt(
  state: GameplayState,
  note: NoteInstance,
  hold: OpenHold,
  releaseTimeMs: number,
): GameplayState {
  let verdict: Judgement;
  if (note.endTimeMs !== undefined && releaseTimeMs >= note.endTimeMs - HOLD_TAIL_TOLERANCE_MS) {
    verdict = hold.headJudgement;
  } else if (releaseTimeMs - hold.pressTimeMs >= HOLD_MIN_SUSTAIN_MS) {
    verdict = downgrade(hold.headJudgement);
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
    hold.pressTimeMs,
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
  inputTimeMs?: number,
): GameplayState {
  const comboBefore = state.combo;
  const scored = noteScore(judgement, comboBefore, note.type === 'break');
  const keepsCombo = judgement === 'perfect' || judgement === 'great' || judgement === 'good';
  const combo = keepsCombo ? comboBefore + 1 : 0;
  const applied = applyHealth(state.health, judgement);

  /*
   * The diagnostics delta, and only when an input caused this judgement.
   *
   * `inputTimeMs` is the *press* for a hold at either of its three endpoints: the tail's
   * resolve instant is a time, not an input, so scoring a hold at its tail would make
   * every hold read uniformly early. An auto-miss passes nothing, and `undefined` is the
   * honest answer — a delta invented for a note nobody played would bias the mean toward
   * "early" by exactly the amount the player never played.
   */
  const timing: JudgedTiming | undefined =
    inputTimeMs === undefined || !Number.isFinite(inputTimeMs)
      ? undefined
      : {
          noteIndex: note.index,
          type: note.type,
          judgement,
          deltaMs: inputTimeMs - note.timeMs,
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

  return applied.depleted ? fail(next, wallClockMs) : next;
}

/**
 * End the run as failed.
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
 * The open holds are dropped rather than resolved: the run is over, its pointer set is gone, and a
 * hold that was being sustained when the bar emptied has no tail left to judge.
 */
function fail(state: GameplayState, wallClockMs: number | undefined): GameplayState {
  if (state.status === 'failed') return state;

  return {
    ...state,
    status: 'failed',
    combo: 0,
    openHolds: {},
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
 * The claimable subset of an already-narrowed note list: not judged, and not currently held open.
 *
 * Takes the list rather than reading `state.notes` so the input path can filter the few notes
 * inside its claim window (`notesInClaimWindow`) without spreading the whole state to pretend they
 * are the whole chart — that spread was itself a per-pointer-sample allocation on the path this
 * work exists to shorten.
 */
function pendingAmong(state: GameplayState, notes: readonly NoteInstance[]): NoteInstance[] {
  return notes.filter(
    note => state.judgements[note.index] === undefined && state.openHolds[note.index] === undefined,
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
 * - `down` / `move` try to claim a note. A claimed hold opens rather than judging, so
 *   its verdict can be decided at its tail.
 * - `up` resolves a hold this pointer owns — the early-release rule.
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

  if (sample.phase === 'up') return releaseHold(withTrail, sample, wallClockMs);

  // Already holding something: this pointer's job is to keep contact, not to judge.
  if (withTrail.holdPointers[sample.pointerId] !== undefined) return withTrail;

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
  // press was not a hit, so there is nothing to sustain.
  if (claimed.type === 'hold' && verdict !== 'miss') {
    const openHolds = {
      ...withClaim.openHolds,
      [claimed.index]: { pointerId: sample.pointerId, headJudgement: verdict, pressTimeMs: sample.timeMs },
    };
    const holdPointers = { ...withClaim.holdPointers, [sample.pointerId]: claimed.index };
    return { ...withClaim, openHolds, holdPointers };
  }

  return resolveNote(withClaim, claimed, verdict, wallClockMs, sample.timeMs);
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
 * Only `down` samples are asked. A `move` is the flick and slide stream at ~100 Hz and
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
 * Release a pointer, resolving any hold it owns.
 *
 * The three cases are phase-3 plan decision 3's, in order: the release is at or past
 * the tail's tolerance (the tier stands), the release came after a real sustain (one
 * tier down), or the pointer never really held the note (a Miss). `releaseAt` owns the
 * rule, so the release and the pause-time settlement cannot disagree.
 *
 * A release also drops the pointer's trail: the next press on the same id is a new
 * gesture, and a stale trail would let it inherit the previous one's speed.
 */
function releaseHold(
  state: GameplayState,
  sample: PointerSample,
  wallClockMs?: number,
): GameplayState {
  const noteIndex = state.holdPointers[sample.pointerId];
  const trails = { ...state.trails };
  delete trails[sample.pointerId];
  // The press is over, so the pointer's "already spent on a note" mark goes with it: the next
  // press on the same id is a fresh gesture and may claim a row change.
  const claimedPointers = { ...state.claimedPointers };
  delete claimedPointers[sample.pointerId];

  const withoutTrail: GameplayState = { ...state, trails, claimedPointers };
  if (noteIndex === undefined) return withoutTrail;

  const hold = withoutTrail.openHolds[noteIndex];
  if (!hold) return withoutTrail;

  const note = withoutTrail.notes.find(candidate => candidate.index === noteIndex);
  if (!note || note.endTimeMs === undefined) {
    // Unreachable for a hold resolved against `song.ts`, which guarantees `endTimeMs`.
    return withoutTrail;
  }

  const resolved = releaseAt(withoutTrail, note, hold, sample.timeMs);
  // A release can fail the run (a Miss that empties the bar), and `finishedAtMs` must be
  // the caller's frame time — `releaseAt` is shared with `pause`, which has no frame.
  return resolved.status === 'failed' && resolved.finishedAtMs === undefined
    ? { ...resolved, finishedAtMs: wallClockMs }
    : resolved;
}

/* -------------------------------------------------------------------------- */
/* Time                                                                       */
/* -------------------------------------------------------------------------- */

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
      if (time >= note.endTimeMs) due.push({ at: note.endTimeMs, kind: 'tail', note });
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
   */
  const expiryOffsetMs = expiryMsFor(0, next.config.windows, next.config.missGraceMs);
  for (const note of next.notes) {
    if (next.openHolds[note.index] !== undefined) continue;
    if (next.judgements[note.index] !== undefined) continue;
    if (!(time > note.timeMs + expiryOffsetMs)) break;
    due.push({
      at: note.timeMs + expiryOffsetMs,
      kind: 'expiry',
      note,
    });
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
      // The pointer is still down at the tail: contact was kept, so the head's tier
      // stands. "Contact maintained" is exactly "no release was seen". The diagnostics
      // delta is the head's press for the reason `releaseHold` gives.
      next = resolveNote(
        { ...next, openHolds, holdPointers },
        event.note,
        open.headJudgement,
        wallClockMs,
        open.pressTimeMs,
      );
      continue;
    }

    if (next.judgements[event.note.index] !== undefined) continue;
    next = resolveNote(next, event.note, 'miss', wallClockMs);
  }

  if (next.status !== 'playing') return next;

  // Cleared: every note judged, and the song past the last note's end.
  const allJudged = next.notes.every(note => next.judgements[note.index] !== undefined);
  if (!allJudged) return next;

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
 * set. `rowCount` and `activeLaneIndicesFor` both read this, so they cannot disagree about which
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
 * How many lanes the player's playfield currently draws — open **or** in flux.
 *
 * Unlike the count timeline this replaces, this is not read from a recorded history: it is derived
 * from the lane model at the run's own instant, so it moves at an arc's **spawn** and at its
 * authored **settle**, not at a swipe. A missed arc therefore changes nothing (it never settles),
 * which is `lanes.ts`'s claim that a missed arc reverts by adding and removing nothing.
 *
 * **The number is not a prefix.** With arbitrary lane sets reachable, `Playfield`'s
 * `layout.lanes.slice(0, rowCount)` can draw the wrong lanes — `upperLeft` where `left` now is. That
 * is a picture bug and phase 4's (it replaces this count with the set); `judgement` tests touches
 * against `state.notes[i].target`, so no judgement reads this. `activeLaneIndicesFor` is the accessor
 * that already reports membership honestly.
 */
export function rowCount(state: GameplayState): number {
  return liveLanesOf(state).length;
}

/**
 * The canonical lane indices the player currently draws, in `LANE_ORDER` order — membership, not a
 * prefix.
 *
 * Derived from the same drawn set `rowCount` counts, so the two always describe the same lanes. The
 * renderer maps this to `config.lanes` and drops the rails and targets of every lane outside it,
 * which is what makes a lane change *visible*: a rail appearing at spawn and vanishing at settle is
 * the picture of a lane change landing.
 */
export function activeLaneIndicesFor(state: GameplayState): readonly LaneIndex[] {
  const live = liveLanesOf(state);
  const indices: LaneIndex[] = [];
  LANE_ORDER.forEach((id, index) => {
    if (live.includes(id)) indices.push(index as LaneIndex);
  });
  return indices;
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

