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
 * sums to `noteCount` exactly, and `result()` throws rather than returning a card that
 * does not add up.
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
  appendPointerSample,
  claimNote,
  isExpired,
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
  judgementWindowsFor,
  type JudgementWindows,
} from './tuning';
import type { DifficultyId, GameplayResult, Judgement, NoteInstance, SongId } from './types';
import { JUDGEMENTS } from './types';

/** The run's in-flight status — the milestone's "outcome", plus the paused state. */
export type GameplayStatus = 'countdown' | 'playing' | 'cleared' | 'failed' | 'paused';

/** Everything a run is configured with. Fixed for the run; `restart` reuses it. */
export type SessionConfig = {
  songId: SongId;
  difficulty: DifficultyId;
  /** Every note, in chart order. `index` is the key every judgement is filed under. */
  notes: readonly NoteInstance[];
  /** The tier's windows. Defaults to `judgementWindowsFor(difficulty)` when built. */
  windows: JudgementWindows;
  /** `meta.breakSection`, or `null` for a song with no break. Gates break notes. */
  breakSection: BreakWindow;
  /** Song time at which the countdown ends and play begins. `0` starts immediately. */
  countdownEndMs: number;
  /** How long past a note's window the session waits before auto-missing it. */
  missGraceMs: number;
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
  };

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
    trails: {},
    finishedAtMs: undefined,
  };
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
 */
export function pause(state: GameplayState): GameplayState {
  if (state.status !== 'playing' && state.status !== 'countdown') return state;

  let settled = state;
  for (const note of state.config.notes) {
    const hold = settled.openHolds[note.index];
    if (hold === undefined) continue;
    settled = releaseAt(settled, note, hold, settled.songTimeMs);
  }
  if (settled.status === 'failed') return settled;

  return { ...settled, status: 'paused' };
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

  return resolveNote({ ...state, openHolds, holdPointers }, note, verdict, undefined);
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
): GameplayState {
  const comboBefore = state.combo;
  const scored = noteScore(judgement, comboBefore, note.type === 'break');
  const keepsCombo = judgement === 'perfect' || judgement === 'great' || judgement === 'good';
  const combo = keepsCombo ? comboBefore + 1 : 0;
  const applied = applyHealth(state.health, judgement);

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
  };

  return applied.depleted ? fail(next, wallClockMs) : next;
}

/**
 * End the run as failed.
 *
 * Every note not yet judged becomes a `miss`, which is the honest card: the player
 * never reached those notes, and a Results screen whose counts stop at the failure
 * point would break the invariant `types.ts` states. Health is not applied again —
 * the bar is already at its floor, and re-applying `−8` per note would be a lie about
 * how far below zero it went.
 */
function fail(state: GameplayState, wallClockMs: number | undefined): GameplayState {
  if (state.status === 'failed') return state;

  const counts = { ...state.counts };
  const judgements: Record<number, Judgement> = { ...state.judgements };

  for (const note of state.config.notes) {
    if (judgements[note.index] !== undefined) continue;
    judgements[note.index] = 'miss';
    counts.miss += 1;
  }

  return {
    ...state,
    status: 'failed',
    judgements,
    counts,
    combo: 0,
    openHolds: {},
    holdPointers: {},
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

/** Notes that can still be claimed: not judged, and not currently held open. */
function pendingNotes(state: GameplayState): NoteInstance[] {
  return state.config.notes.filter(
    note => state.judgements[note.index] === undefined && state.openHolds[note.index] === undefined,
  );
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
  const withTrail: GameplayState = {
    ...state,
    trails: { ...state.trails, [sample.pointerId]: trail },
  };

  if (withTrail.status !== 'playing') return withTrail;

  if (sample.phase === 'up') return releaseHold(withTrail, sample, wallClockMs);

  // Already holding something: this pointer's job is to keep contact, not to judge.
  if (withTrail.holdPointers[sample.pointerId] !== undefined) return withTrail;

  const judged = new Set(Object.keys(withTrail.judgements).map(Number));
  for (const index of Object.keys(withTrail.openHolds)) judged.add(Number(index));

  const { claimed } = claimNote(pendingNotes(withTrail), sample, trail, {
    windows: withTrail.config.windows,
    breakSection: withTrail.config.breakSection,
    claimed: judged,
  });
  if (!claimed) return withTrail;

  const verdict = judgementFor(claimed.timeMs, sample.timeMs, withTrail.config.windows);

  // A hold inside the grace but past its Bad window is a `miss` and needs no tail: the
  // press was not a hit, so there is nothing to sustain.
  if (claimed.type === 'hold' && verdict !== 'miss') {
    const openHolds = {
      ...withTrail.openHolds,
      [claimed.index]: { pointerId: sample.pointerId, headJudgement: verdict, pressTimeMs: sample.timeMs },
    };
    const holdPointers = { ...withTrail.holdPointers, [sample.pointerId]: claimed.index };
    return { ...withTrail, openHolds, holdPointers };
  }

  return resolveNote(withTrail, claimed, verdict, wallClockMs);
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

  const withoutTrail: GameplayState = { ...state, trails };
  if (noteIndex === undefined) return withoutTrail;

  const hold = withoutTrail.openHolds[noteIndex];
  if (!hold) return withoutTrail;

  const note = withoutTrail.config.notes.find(candidate => candidate.index === noteIndex);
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
  for (const note of next.config.notes) {
    const open = next.openHolds[note.index];
    if (open && note.endTimeMs !== undefined && time >= note.endTimeMs) {
      due.push({ at: note.endTimeMs, kind: 'tail', note });
      continue;
    }
    if (open) continue;
    if (next.judgements[note.index] !== undefined) continue;
    if (isExpired(note, time, next.config.windows, next.config.missGraceMs)) {
      due.push({
        at: note.timeMs + next.config.windows.bad + next.config.missGraceMs,
        kind: 'expiry',
        note,
      });
    }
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
      // stands. "Contact maintained" is exactly "no release was seen".
      next = resolveNote({ ...next, openHolds, holdPointers }, event.note, open.headJudgement, wallClockMs);
      continue;
    }

    if (next.judgements[event.note.index] !== undefined) continue;
    next = resolveNote(next, event.note, 'miss', wallClockMs);
  }

  if (next.status !== 'playing') return next;

  // Cleared: every note judged, and the song past the last note's end.
  const allJudged = next.config.notes.every(note => next.judgements[note.index] !== undefined);
  if (!allJudged) return next;

  const lastEndMs = next.config.notes.reduce(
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
  return state.config.notes.length - judgedCount(state);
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
 * return one would put the outro on screen mid-song. Also throws if the counts do not
 * sum to the note count — the invariant `types.ts` states, checked at the one place it
 * is observable rather than trusted.
 */
export function result(state: GameplayState): GameplayResult {
  if (state.status !== 'cleared' && state.status !== 'failed') {
    throw new Error(`session: result() called on a run that is still ${state.status}`);
  }

  const total = countedTotal(state);
  const noteCount = state.config.notes.length;
  if (total !== noteCount) {
    throw new Error(
      `session: the judgement counts sum to ${total} but the chart has ${noteCount} notes — ` +
        'a Results card must add up (phase-3 plan decision 3)',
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
    noteCount,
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

