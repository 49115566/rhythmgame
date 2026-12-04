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
import type { Lane, LaneId, Point } from './geometry';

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
 * One **session** row change: an instant and how many lanes are live from it — schema v2's shape,
 * kept as the bridge's input and nothing else's.
 *
 * This is no longer part of the chart file, and it is no longer how a run works. Schema v3 replaced
 * `ChartHeader.rows` with `ChartHeader.lanes`, an opening lane *set*, and the session resolves
 * against the live lane model (`session.ts` calls `lanes.ts#resolveSpawnLanes` and `laneStatesAt`)
 * rather than against any count timeline. What survives is a shape `resolveSong`'s **optional**
 * `rowHistory` argument still accepts and `lanes.ts#laneSetHistoryOf` converts — the v2 bridge that
 * open question 1 of the phase-6 plan decided to **keep** rather than retire.
 *
 * Its live callers are `song.test.ts` and the bridge's own tests in `lanes.test.ts`. No app route
 * passes it: `app/game.tsx` resolves with the chart's opening set, so the fold a player gets comes
 * from the arcs they performed, not from a recorded count.
 *
 * The behaviour it describes is still the game's: a player who misses an arc stays where they were,
 * and the notes that would have used the new lane fold onto the nearest open lane on the same side —
 * `lanes.ts#foldLane`, which is pure and total, so two players who miss the same arc get the same
 * chart. A chart file carrying a `rows` key is a v2 file the reader names as such rather than a
 * shape it accepts.
 */
export type RowChange = {
  /** Song time the count applies from, ms. */
  timeMs: number;
  /** Lanes live from `timeMs` on: schema v2's `2 … 6`, one of `LANE_SET_SIZES`. */
  count: number;
};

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
 * `lanes` is the chart's **opening lane set**, as ids — schema v3's replacement for v2's row
 * timeline. It is **required and must name at least one lane per side**: an author states which
 * lanes their song opens with even when it never changes, and a missing key is then a typo the
 * format catches rather than a chart that quietly plays all six. The order it is written in is
 * not constrained; `parseChart` normalises it to `LANE_ORDER` order so every reader sees one
 * canonical set.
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
  /** Schema v3: the lanes open at 0 ms, in `LANE_ORDER` order after parse. */
  lanes: readonly LaneId[];
};

/**
 * One authored note, exactly as a chart file carries it.
 *
 * `lane` is a `LaneId` — schema v3 names a lane rather than indexing the lanes live at its time, so
 * a note's lane means one physical lane whatever the chart's lane set is doing. Two documented
 * warts, both decided by the format rather than here:
 *
 * - `lane` stays **required** even for `break` notes, which are drawn at
 *   `PLAYFIELD_CENTRE` and ignore it. It must still be an id `LANE_ORDER` knows, but it need not
 *   appear in the header's `lanes`: a rectangular record keeps the validator's table one row per
 *   field rather than a per-type field matrix, and the validator exempts break from *membership*.
 * - the two optional fields are each the second half of a pair: `durationMs` on `hold` and on
 *   `laneChange`, `toLane` on `laneChange` only. They are optional here because one record covers
 *   five note types — `parseChart` is what enforces the pairing, in both directions.
 */
export type ChartNote = {
  /** Hit time on the song's timeline, ms. */
  timeMs: number;
  lane: LaneId;
  type: NoteType;
  /** Hold and laneChange: how long the gesture lasts, ms. */
  durationMs?: number;
  /** LaneChange only: the lane the gesture arrives at. Never equal to `lane`. */
  toLane?: LaneId;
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
 * `geometry` holds the resolved `Lane` under a **different key from `lane`** on purpose:
 * `note.lane` is the lane the **chart authored**, `note.geometry` is the lane the note is actually
 * played on — that lane after `lanes.ts#foldLane` folded it into the lanes the player had open. A
 * note whose lane change the player missed has the authored id in one field and the folded lane in
 * the other, which is exactly the pair a judgement and a diagnostic need; one field could not carry
 * both.
 *
 * `toLane` is the **effective end lane** of a `laneChange` — the counterpart of `geometry` being the
 * effective start. As authored it is the note's arrival lane; as a run resolves it, it is that pair
 * after §4.6's refold (`lanes.ts#refoldChange`), so it names a lane that really is reachable for
 * this player. The authored pair stays on the chart note (`ChartNote.toLane`) and on the run's
 * `config.notes`; this field is what the release is judged against and what an arc is drawn between.
 */
export type NoteInstance = {
  /** Index into the chart's `notes`, so a judgement can name its note. */
  index: number;
  /** Hit time on the song's timeline, ms, with the chart offset already applied. */
  timeMs: number;
  /** Hold and laneChange: the time the gesture ends, ms. */
  endTimeMs?: number;
  lane: LaneId;
  type: NoteType;
  /** LaneChange only: the authored lane the gesture arrives at. */
  toLane?: LaneId;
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
