/**
 * The chart resolver — phase 3, milestone 3.
 *
 * `resolveSong` is the step between "a validated chart" and "something the renderer,
 * the session reducer and the charts' own diagnostics can read": it applies the chart's
 * author offset, attaches each note's lane geometry, and derives the two windows the
 * gameplay route needs (the countdown pre-roll and the outro after the last note).
 *
 * # What is deliberately not here
 *
 * - **No asset registry.** `@/assets/registry` calls `require()` on an `.m4a`, which in
 *   Node reads an audio file as JavaScript and throws — so a resolver that imported it
 *   could not be tested, and decision 1 of the phase plan is that every engine decision
 *   is testable in Node. The song's `meta` comes in as an argument. The registry meets
 *   the chart in `playable.ts`, which is the one module that binds the two and the only
 *   one that must run on a device (or under Metro) to work.
 * - **No `travelMs` formula.** Milestone 4 owns `tuning.ts`, where
 *   `travelMs = clamp(TRAVEL_BASE_MS / noteSpeed, 400, 4000)` is a tuning value beside
 *   the rest. Taking `travelMs` as an argument keeps one spelling of that rule; a second
 *   copy here would drift the moment the tuning pass touches the first.
 *
 * # The offset is applied here, not in `parseChart`
 *
 * `parseChart` validates a chart's times against the song *as authored* — that is what
 * makes it usable on a file whose song it has never seen, and it is why phase 4's
 * validator can call it in Node. `offsetMs` is a per-chart nudge applied to every note at
 * load, so it is a resolve-time transformation. The consequence is real and handled
 * below: a nonzero offset is the one way a note can leave the song after validation, so
 * the shifted times are checked again and a note pushed outside fails naming its index.
 *
 * # Two offsets, summed once — phase 6, milestone 11
 *
 * The combined shift is `chart.offsetMs + playerOffsetMs`: the chart's author offset (a
 * build-time fact, `0` on all sixteen shipped charts) and the player's Offset setting (a
 * run-time choice, ±100 ms by 0.1). They are **summed in exactly one place**, into the one
 * `offsetMs` local that every downstream use reads — every note's `timeMs`, every hold's or
 * arc's `endTimeMs`, and the fold's history seed. A second `+ playerOffsetMs` anywhere would be
 * the bug this milestone's plan names as its one trap: with a player offset on, a note would move
 * and the lane set would not, and every committed chart having `offsetMs: 0` means no existing
 * test would notice.
 *
 * The combined value is also carried out on `PlayableSong.offsetMs`, because the caller that
 * builds a run's configuration from the resolved song must read the *resolved* total rather than
 * re-deriving it from the chart. That restatement is the trap; the field is what makes reading it
 * the only option.
 *
 * # The throw is a guard, not a policy
 *
 * A note pushed outside `0…lengthMs` by the *chart's* offset is an authoring mistake and
 * throwing is right. A player offset can reach the same check, and with `OFFSET_MAX_MS =
 * 100` no shipped chart can: measured against the committed files, the tightest headroom is
 * **172 ms** (Overclock Expert's last note's end to its song's end) and the earliest first
 * note is **5517 ms** (the same chart) against a −100 ms floor, so the guard stays
 * unreachable in practice. It is kept — a future chart authored within 100 ms of its song's
 * edge would make it reachable, and a red box naming both offsets is a better failure than a
 * note silently outside the song. But the message names **both** offsets rather than only
 * the chart's, so a player setting is never reported as an authoring bug.
 *
 * # Lanes: the opening set, and an optional v2 history
 *
 * Schema v3 authors lanes as ids. A chart's header states the lane **set** it opens with, and a
 * `laneChange` note carries a `toLane` its arc moves to — so a note's authored lane is one physical
 * lane regardless of what any set is doing. This resolver therefore does **not** need a timeline to
 * place notes: it seeds a one-entry lane-set history from `laneSetOf(chart.lanes)` at `offsetMs`
 * and folds every note against that. A run's real folding — which arcs the player performed — is
 * `session.ts`'s, against the live lane model (`resolveSpawnLanes`/`laneStatesAt`), not this
 * module's.
 *
 * Two facts that keep this honest:
 *
 * - **`rowHistory` is optional and no app route passes it.** It is schema v2's count timeline,
 *   kept because `resolveSong` has always accepted it and `D11`/phase 6's open question 1 decided
 *   to keep the bridge rather than break the contract. Its callers are `song.test.ts` and
 *   `lanes.test.ts`'s bridge tests.
 * - **The default is not "every change claimed."** v2's default was the chart's own timeline; v3's
 *   default is the opening set, one entry, because the arcs are notes rather than a timeline this
 *   function could apply. A caller that wants the performed-arcs fold uses the session.
 */

import type { SongMeta } from '@/assets/types';
import { REFERENCE_LAYOUT, type GameplayLayout } from '@/game/geometry';
import {
  laneSetHistoryOf,
  laneSetOf,
  notesForLaneHistory,
  type LaneSetChange,
  type RelaneableNote,
} from '@/game/lanes';
import type { Chart, DifficultyId, NoteInstance, RowChange, SongId } from '@/game/types';

/**
 * How far before the first note the countdown starts, in ms.
 *
 * **Provisional** — milestone 6 owns the countdown's animation and milestone 9's tuning
 * pass owns its length. 1500 ms is enough for a three-beat lead-in at 168 BPM (1071 ms)
 * plus a beat of settle, and it is deliberately not derived from the chart's `bpm`: a
 * window that moved with the tempo would make the pre-roll feel different on every song
 * for no player-visible reason.
 *
 * The window is `[0, firstNoteMs − LEAD_IN_MS]`, i.e. it *ends* where the lead-in ends,
 * so the countdown animation occupies its tail and the remainder is the song's intro
 * playing under it. On Neon Skyline that is 8571 − 1500 = a 7071 ms window, which is
 * long because the song's intro really is six bars. A chart whose first note comes
 * sooner simply has a shorter pre-roll; `endMs` is clamped at 0 so a very early first
 * note cannot produce a negative window.
 */
export const LEAD_IN_MS = 1500;

/** A closed time range on the song's timeline, in ms. */
export type TimeWindow = {
  startMs: number;
  endMs: number;
};

/**
 * A chart resolved against its song, ready to play.
 *
 * `notes` is the chart's own order, index for index — `NoteInstance.index` is an index
 * into `chart.notes`, which is what lets a judgement name its note and what makes
 * "sum of judgement counts equals the note count" (decision 3) checkable.
 *
 * No `audio` field: this type must stay importable from a Node test, and an asset handle
 * only means anything inside the bundle. `playable.ts`'s loaded song is this plus the
 * handle, which is the only place the two vocabularies meet.
 */
export type PlayableSong = {
  songId: SongId;
  difficulty: DifficultyId;
  meta: SongMeta;
  chart: Chart;
  /** How long a note is on screen before its hit time, from the note-speed setting. */
  travelMs: number;
  /**
   * The shift applied to every instant in this song, in ms: `chart.offsetMs + playerOffsetMs`.
   *
   * Carried because the fold's history seed has to move with the notes — a lane set seeded at the
   * authored `0` while the notes moved by 20 ms would fold a note against the wrong instant — and
   * because a caller asking "how far did this song move?" should read the answer rather than
   * recompute it. `0` for a chart with no author offset at the default setting.
   */
  offsetMs: number;
  notes: NoteInstance[];
  /** Pre-roll: song start to the first note minus `LEAD_IN_MS`. */
  countdownWindow: TimeWindow;
  /** After the last note ends, to the end of the song. */
  outroWindow: TimeWindow;
};

/** What a caller must supply. `meta` is the song's own `SongMeta`, from the registry. */
export type ResolveSongInput = {
  meta: SongMeta;
  chart: Chart;
  /** `tuning.ts`'s `travelMs` for the current note speed — passed in, not derived here. */
  travelMs: number;
  /**
   * The layout to resolve against — **optional, defaulting to the reference instance**.
   *
   * This is the one argument that makes the resolver width-aware, and it is optional on
   * purpose (phase 4's plan, decision 2): `resolveSong({meta, chart, travelMs})` keeps
   * meaning exactly what it meant in phase 3, so `chart.test.ts` and `session.test.ts` need
   * no change and their assertions stay true. `game.tsx` passes the device layout, because
   * `NoteInstance.target` is baked at resolve time and `judgement.ts#claimNote` tests a
   * touch against it — a device-width canvas with a reference-width target would put every
   * corner's hit area in the wrong place with no visible symptom.
   */
  layout?: GameplayLayout;
  /**
   * A **v2** row-change timeline the caller wants folded against — schema v2's compression.
   *
   * Optional, and **absent on every app route**: `game.tsx` builds a run through `session.ts`,
   * which folds against the live lane model as the player performs arcs, so no real run takes this
   * path. Its live callers are `song.test.ts` and `lanes.test.ts`'s bridge tests.
   *
   * When supplied it wins over the chart's opening set, and it is a **count** timeline rather than
   * a lane-set one because that is v2's authored shape; `lanes.ts#laneSetHistoryOf` is the one
   * count → lane-set conversion. When absent, the history is a single entry: the chart's own
   * opening set at the combined offset. That is **not** "every change claimed" — v3's arcs are
   * notes this resolver does not apply — it is the set the chart opens with.
   */
  rowHistory?: readonly RowChange[];
  /**
   * The **player's** Offset setting, in ms — the `09_settings.json` row, ±100 by 0.1.
   *
   * Optional and defaulting to `0`, so `resolveSong({meta, chart, travelMs})` keeps meaning what
   * it has meant since phase 3 and `chart.test.ts` / `session.test.ts` need no change. It is
   * summed with `chart.offsetMs` into one shift (see the header) and never used on its own.
   *
   * A non-finite value `fail()`s rather than landing in every note's time as `NaN`: a `NaN` time
   * fails every comparison, so no note would ever be judged and the run would look like a render
   * bug. The guard is `travelMs`'s, for `travelMs`'s reason.
   */
  playerOffsetMs?: number;
};

/**
 * The `ChartTiming` a `SongMeta` implies, for `parseChart`.
 *
 * Exported so the registry-binding module and phase 4's Node-side validator derive the
 * two numbers the same way, instead of each reaching into `meta.schema` and
 * `meta.breakSection` by hand.
 */
export function chartTimingOf(meta: SongMeta): { lengthMs: number; breakSection: { startMs: number; endMs: number } | null } {
  const breakSection = meta.breakSection;
  return {
    lengthMs: meta.schema.lengthMs,
    breakSection: breakSection === null ? null : { startMs: breakSection.startMs, endMs: breakSection.endMs },
  };
}

function fail(message: string): never {
  throw new Error(`song: ${message}`);
}

/**
 * Resolve a validated chart into the playable payload.
 *
 * Throws if the chart's own `songId` disagrees with the `meta` passed in — that pair is
 * the one thing this function can check about provenance and the one that would otherwise
 * make every note sit at the wrong time with no visible symptom. It also throws if the
 * author offset pushes a note (or a hold's end) outside the song.
 */
export function resolveSong({
  meta,
  chart,
  travelMs,
  layout = REFERENCE_LAYOUT,
  rowHistory,
  playerOffsetMs = 0,
}: ResolveSongInput): PlayableSong {
  if (chart.songId !== (meta.song.split('/')[1] as SongId)) {
    fail(
      `chart is for ${JSON.stringify(chart.songId)} but the song meta is ${JSON.stringify(meta.song)} — ` +
        'resolving a chart against another song’s timing would put every note at the wrong time',
    );
  }
  if (!(travelMs > 0) || !Number.isFinite(travelMs)) {
    fail(`travelMs is ${travelMs}; a note must be on screen for a positive, finite time`);
  }
  if (!Number.isFinite(playerOffsetMs)) {
    fail(
      `playerOffsetMs is ${playerOffsetMs}; the offset setting must be a finite number of milliseconds ` +
        '(a NaN would land in every note’s time and no note would ever be judged)',
    );
  }

  const lengthMs = meta.schema.lengthMs;
  /*
   * The one sum. Every use below — a note's time, a gesture's end, the fold's history seed — reads
   * this local, so the two offsets cannot be applied to one and not another. See the header.
   */
  const offsetMs = chart.offsetMs + playerOffsetMs;

  /*
   * First pass: time, type and duration. No lane geometry yet, because the fold is applied in one
   * place — `lanes.ts`'s `notesForLaneHistory` — rather than re-derived here.
   */
  const timed: RelaneableNote[] = chart.notes.map((note, index) => {
    const timeMs = note.timeMs + offsetMs;

    if (timeMs < 0 || timeMs > lengthMs) {
      fail(
        `note ${index} is at ${timeMs} ms after the chart offset ${chart.offsetMs} ms ` +
          `plus the player offset ${playerOffsetMs} ms, outside the song's 0–${lengthMs} ms`,
      );
    }

    /*
     * Both of schema v3's gestures with a length derive `endTimeMs` here: a `hold` lasts, and a
     * `laneChange` arcs for a stated duration. One branch rather than two, because the rule is
     * literally the same rule — `durationMs` means "how long this gesture lasts" in both cases
     * (`types.ts#ChartNote`) — and a second copy would be a second chance to forget the song-end
     * guard. The messages name the type so a failure says which gesture was at fault.
     */
    const hasDuration = note.type === 'hold' || note.type === 'laneChange';
    let endTimeMs: number | undefined;
    if (hasDuration) {
      // `parseChart` guarantees a note with a duration carries `durationMs`; the `?? 0` is for
      // the type checker, and the guard below is what catches a hand-built chart that skipped the
      // validator rather than letting a zero-length gesture through silently.
      const durationMs = note.durationMs ?? 0;
      if (!(durationMs > 0)) {
        fail(`note ${index} is a ${note.type} with no duration; a ${note.type} must last longer than 0 ms`);
      }
      endTimeMs = timeMs + durationMs;
      if (endTimeMs > lengthMs) {
        fail(
          `note ${index} is a ${note.type} ending at ${endTimeMs} ms after the chart offset ` +
            `${chart.offsetMs} ms plus the player offset ${playerOffsetMs} ms, past the song's ${lengthMs} ms`,
        );
      }
    }

    // Built in one expression rather than assigned field by field: `RelaneableNote` is the
    // session's `NoteInstance` shape, whose fields are readonly.
    //
    // `toLane` is the arc's arrival lane, carried through to `NoteInstance` (D8): phase 3 judges a
    // release against it and phase 4 draws the curve between the two endpoints. It is the authored
    // *id* rather than a resolved lane because a fold settles where the note is played, not where
    // the gesture ends.
    return {
      index,
      timeMs,
      lane: note.lane,
      type: note.type,
      ...(endTimeMs === undefined ? {} : { endTimeMs }),
      ...(note.toLane === undefined ? {} : { toLane: note.toLane }),
    };
  });

  /*
   * The lane history to fold against. Three things to keep straight, and they are all here rather
   * than spread across the callers:
   *
   * 1. **A caller-supplied `rowHistory` wins**, and it is a **count** timeline (schema v2's shape).
   *    It goes through `laneSetHistoryOf`, the one count → lane-set conversion. No app route passes
   *    it — see the input's own doc — so this branch is the bridge's, kept for `resolveSong`'s
   *    long-standing contract rather than for a run.
   * 2. **Otherwise the chart's own opening set is the whole history** — one entry at `offsetMs`,
   *    with `chart.lanes` as a lane *set* (D10). This is where v2's `chart.rows` used to be, and the
   *    shape differs in a way worth naming: `chart.rows` was a count, so `laneSetForCount` mapped it
   *    through `LANE_ORDER.slice(0, count)`, a **prefix**. A v3 `lanes` header can name any
   *    `LANE_ORDER`-ordered set, so it is seeded as the set itself and never as a count — a
   *    four-lane opening set is `['upperLeft','upperRight','lowerLeft','lowerRight']`, not the
   *    first four lanes of the layout with `left`/`right` in their place.
   * 3. **The offset is applied to the history too.** Otherwise a nonzero `offsetMs` would fold each
   *    note against the lanes live at the *authored* time rather than at the time the player hears
   *    it. `offsetMs` is the combined chart-plus-player shift, read from the same local the notes
   *    read, on purpose.
   */
  const shiftedHistory: RowChange[] = (rowHistory ?? []).map(change => ({
    timeMs: change.timeMs + offsetMs,
    count: change.count,
  }));
  const laneHistory: LaneSetChange[] =
    rowHistory === undefined
      ? [{ timeMs: offsetMs, lanes: laneSetOf(chart.lanes) }]
      : laneSetHistoryOf(shiftedHistory);

  const notes: NoteInstance[] = notesForLaneHistory(
    timed,
    laneHistory,
    layout.lanes,
    layout.centre,
  );

  // `parseChart` rejects an empty chart, so a resolved song always has a first note. The
  // guard is here so a hand-built chart cannot produce a `-Infinity` countdown window.
  const first = notes[0];
  if (first === undefined) fail('the chart resolves to no notes');

  // The last note's *end*, so a hold that rings into the outro is part of the outro rather
  // than of the play window.
  const lastEndMs = notes.reduce(
    (latest, note) => Math.max(latest, note.endTimeMs ?? note.timeMs),
    Number.NEGATIVE_INFINITY,
  );

  const countdownEndMs = Math.max(0, first.timeMs - LEAD_IN_MS);
  // A first note that lands inside the lead-in leaves a zero-length window rather than a
  // negative one: the countdown is then "already over" and the chart starts immediately.
  const countdownWindow: TimeWindow = { startMs: 0, endMs: countdownEndMs };
  const outroWindow: TimeWindow = { startMs: lastEndMs, endMs: lengthMs };

  return {
    songId: chart.songId,
    difficulty: chart.difficulty,
    meta,
    chart,
    travelMs,
    offsetMs,
    notes,
    countdownWindow,
    outroWindow,
  };
}
