/**
 * The gameplay vocabulary — phase 3, milestone 1.
 *
 * The types the rest of phase 3 shares: what a chart is, what a note is once it
 * has been resolved against geometry, and what a finished run reports. Nothing
 * here has behaviour or data, and there is no `require()` — this file is safe to
 * import from anywhere, including the Node test runner.
 *
 * # Derived, not re-spelled
 *
 * `NoteType`, `SongId`, `DifficultyId` and `SkinId` are **re-exported from
 * `@/assets/types`** rather than declared again. Phase 2 already owns those ids
 * and their tuples (`NOTE_TYPES`, `SONG_IDS`, …), and a second spelling here
 * would be a second thing to keep in step — precisely what
 * `src/assets/types.ts`'s header warns about.
 *
 * # Provisional shapes
 *
 * `Chart`, `ChartNote`, `NoteInstance`, `GameplayResult` and `GameplayOutcome`
 * are the contract later milestones are written against, but the milestone that
 * *consumes* each one owns its final shape:
 *
 * - `Chart` / `ChartNote` — milestone 3 (`chart.ts`, `parseChart`, and the
 *   load-time rules). This file deliberately encodes **no validation**: the
 *   record is permissive about what it cannot see, and `parseChart` is what
 *   rejects a hold without `durationMs`.
 * - `NoteInstance` — milestone 3's `song.ts` resolves chart notes against
 *   geometry; the field list here is what that resolver is known to need.
 * - `GameplayResult` / `GameplayOutcome` — milestone 4's `session.ts` produces
 *   it, the `/results` stand-in draws it, phase 6 keeps the contract.
 *
 * If a later milestone finds one of these wrong, changing it here is the cheap
 * edit — this comment exists so that reads as intent rather than drift.
 */

import type { DifficultyId, NoteType, SkinId, SongId } from '@/assets/types';
import type { Lane, LaneIndex, Point } from './geometry';
// A **type-only** import, and deliberately circular: `rows.ts` imports this module's note
// vocabulary as types and this module imports `RowChange` as a type, so both edges are erased at
// compile time and no runtime cycle exists. Declaring the shape twice instead would be two things
// to keep in step — the mistake this file's header warns about.
import type { RowChange } from './rows';

export type { DifficultyId, NoteType, SkinId, SongId };

/* -------------------------------------------------------------------------- */
/* Judgement                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The five judgement tiers, best to worst — the order every array, ladder and
 * count record here uses.
 *
 * `project-description.md` §"Supporting systems" is the source: the wireframe
 * names Perfect, Good, Bad and Miss, and **Great is added** so judgement feedback
 * is not coarse. Phase 6's Results card draws these counts; that is why the names
 * are the wireframe's own where they overlap.
 *
 * A tuple rather than a bare union, following `src/assets/types.ts`: iteration
 * (counts, ladders, the Results card) is the common use, and
 * `Record<Judgement, number>` then cannot go a key short.
 */
export const JUDGEMENTS = ['perfect', 'great', 'good', 'bad', 'miss'] as const;

export type Judgement = (typeof JUDGEMENTS)[number];

/* -------------------------------------------------------------------------- */
/* Charts                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Which way a slide runs relative to the lane's outward direction.
 * `outward` is the default and `inward` is carried by half of the shipped Expert chart's slides.
 */
export type SlideDir = 'outward' | 'inward';

/**
 * One authored row change: an instant and how many lanes are live from it — **schema v2**.
 *
 * The chart's `rows` timeline is the author's *intent*: `rowCountAt(rows, t)` is how many rows
 * the player is asked to have at `t`, and each note's `lane` is a **local** index into the rows
 * live at that note's own time (`0 … rowCountAt(rows, timeMs) − 1`). A player who misses the
 * swipe stays at the count they had, and the notes that would have used the new lane fold onto
 * the middle one — `rows.ts#compressLane`, which is pure and total, so two players who miss the
 * same slide get the same chart.
 *
 * **Declared in `rows.ts` and re-exported here** rather than declared twice: the session records
 * the player's own history as this same shape, and two spellings would be two things to keep in
 * step.
 */
export type { RowChange } from './rows';

/**
 * A chart's header — the metadata phase 4's authoring tools write and the
 * loader reads.
 *
 * `level` / `levelSuffix` are the medallion's number and optional suffix (`13+`
 * in the wireframe), which is a *level*, not the difficulty tier; the tier is
 * `difficulty`. `offsetMs` is the chart author's per-song nudge, applied to every
 * `timeMs` at load so the chart stays in the song's own sample-derived time base.
 *
 * `songId` and `difficulty` are the closed asset ids, not `string`: a chart for a
 * song that does not exist should fail `typecheck`, and `parseChart` is what
 * fails a *file* that disagrees with its path.
 *
 * `rows` is schema v2's row timeline — see `RowChange`. It is **required and may be empty**:
 * empty means "the default count (every lane), always", which is every phase-3/4 chart.
 */
export type ChartHeader = {
  schemaVersion: number;
  songId: SongId;
  difficulty: DifficultyId;
  level: number;
  /** The wireframe's `13+` suffix. Present only when the level has one. */
  levelSuffix?: string;
  bpm: number;
  /** Author's global timing nudge in ms, added to every note time at load. */
  offsetMs: number;
  /** Schema v2: how many lanes are live, over time. Empty means the default count throughout. */
  rows: RowChange[];
};

/**
 * One authored note, exactly as a chart file carries it.
 *
 * `lane` is a **local** row index, `0–5`: schema v2's row count makes the number of live lanes a
 * function of time, and a note authors `lane` in the space of the count at its own time
 * (`0 … rowCountAt(chart.rows, timeMs) − 1`). Because `rows.ts`'s live set is a *prefix* of
 * `LANE_ORDER`, a local index is also the canonical lane index — so `0–3` keeps exactly the
 * meaning it had before the six-lane layout, and a chart with no row changes is unchanged. Two
 * documented warts, both decided by milestone 3 rather than here:
 *
 * - `lane` stays **required** even for `break` notes, which are drawn at
 *   `PLAYFIELD_CENTRE` and ignore it. A rectangular record keeps phase 4's
 *   validator table simple; the validator is told to exempt break from
 *   lane-validity checking.
 * - `durationMs` is present on holds and only on holds; `slideDir` on slides and
 *   only on slides. Both are optional here because one record covers five note
 *   types — `parseChart` is what enforces the pairing.
 */
export type ChartNote = {
  /** Hit time on the song's timeline, ms. */
  timeMs: number;
  lane: LaneIndex;
  type: NoteType;
  /** Hold only: how long contact must be sustained, ms. */
  durationMs?: number;
  /** Slide only: which way the swipe runs. `outward` is the default. */
  slideDir?: SlideDir;
};

/** A parsed, validated chart: its header plus its notes in time order. */
export type Chart = ChartHeader & { notes: ChartNote[] };

/* -------------------------------------------------------------------------- */
/* Resolved notes                                                             */
/* -------------------------------------------------------------------------- */

/**
 * A chart note resolved against the song and the geometry, ready to spawn,
 * draw and judge — the output of `song.ts` and the input to the renderer and the
 * session reducer.
 *
 * `geometry` holds the resolved `Lane` under a **different key from `lane`** on
 * purpose: `note.lane` is the authored index (`0–5`, in the row count at its time), `note.geometry`
 * is the lane it is actually played on — that lane after `rows.ts#compressLane` folded it into the
 * rows the player had. Two fields named `lane` with different types would be a trap, and a note
 * whose slide was missed has one of each.
 */
export type NoteInstance = {
  /** Index into the chart's `notes`, so a judgement can name its note. */
  index: number;
  /** Hit time on the song's timeline, ms, with the chart offset already applied. */
  timeMs: number;
  /** Hold only: the time contact must be sustained to, ms. */
  endTimeMs?: number;
  lane: LaneIndex;
  type: NoteType;
  slideDir?: SlideDir;
  /** The resolved lane: `from` (spawn point), `to` (hit target). */
  geometry: Lane;
  /** `hitTargetCentre(geometry)` — hoisted so the hot path does no geometry. */
  target: Point;
};

/* -------------------------------------------------------------------------- */
/* Results                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * How a run ended.
 *
 * `cleared` is the song finishing; `failed` is health reaching zero; `quit` is
 * the player leaving from the pause menu. Phase 3's session reducer also has
 * in-flight states (`countdown`, `playing`, `paused`) — those belong to the
 * reducer's state, not to a *result*, which is why they are not here.
 */
export type GameplayOutcome = 'cleared' | 'failed' | 'quit';

/** The stamp word the Results card shows: the wireframe's `CLEAR` / `FC` / `AP`. */
export type GameplayStamp = 'clear' | 'fullCombo' | 'allPerfect' | 'failed';

/**
 * What a finished run reports — the contract phase 6's Results screen keeps.
 *
 * The invariant that matters: `judgementCounts` sums to `noteCount`. Decision 3
 * of the phase plan is one judgement per note (a hold's head is judged once, and
 * downgraded a tier if contact is dropped), and `wireframes/02_results_screen.json`
 * draws those counts, so a card that does not add up would be visible.
 *
 * `noteCount` is **notes resolved**, not the chart's length. A cleared run resolves
 * every note; a failed one stops at the note that emptied the health bar, and the
 * notes that never flew by are not counted as misses (the bug-fix pass changed
 * this — see `session.ts#fail`). So the card describes the portion of the chart the
 * player actually reached, and its five rows always add up to `noteCount`.
 *
 * `accuracy` is `0–1`, not a percentage; formatting is the screen's job. `grade`
 * and `stamp` are computed by `scoring.ts` (milestone 4), not by the screen.
 * `finishedAtMs` is epoch ms, for the card's date line — named `finishedAtMs`
 * rather than `stamp` so it cannot be confused with `stamp`, the word.
 */
export type GameplayResult = {
  songId: SongId;
  difficulty: DifficultyId;
  score: number;
  /** 0–1. */
  accuracy: number;
  grade: 'SS' | 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
  stamp: GameplayStamp;
  judgementCounts: Record<Judgement, number>;
  maxCombo: number;
  /** Notes resolved. `judgementCounts` must sum to this. */
  noteCount: number;
  outcome: GameplayOutcome;
  /** When the run finished, epoch ms — the results card's date line. */
  finishedAtMs: number;
};
