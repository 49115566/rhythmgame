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
 */

import type { SongMeta } from '@/assets/types';
import {
  REFERENCE_LAYOUT,
  hitTargetCentre,
  type GameplayLayout,
  type Lane,
} from '@/game/geometry';
import type { Chart, DifficultyId, NoteInstance, SongId } from '@/game/types';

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
 * playing under it. On the placeholder that is 8571 − 1500 = a 7071 ms window, which is
 * long because Neon Skyline's intro really is six bars. A chart whose first note comes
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
 * The lane geometry for an authored lane index, from `layout`.
 *
 * A `break` note's `lane` is required by the record and ignored (`chart.ts`'s documented
 * wart): it is drawn at the layout's centre and its target is the centre, so its
 * `geometry` is never used to place it. But `NoteInstance.geometry` is not optional, and
 * `parseChart` deliberately exempts break from lane *validity*, so an authored
 * `lane: 9` on a break must not crash the resolver. Such a note gets lane 0's geometry —
 * a placeholder value, never drawn — rather than an error, because a break note's lane is
 * genuinely meaningless rather than wrong.
 *
 * The `?? layout.lanes[0]` fallback is also the thing that makes a *stale* lane range dangerous:
 * if the validator and the geometry ever disagreed about how many lanes exist, an out-of-range
 * lane would resolve here onto lane 0 instead of failing. That is why `chart.ts` derives its range
 * from `LANE_ORDER` rather than carrying a literal — see its header.
 */
function laneGeometryFor(layout: GameplayLayout, lane: number): Lane {
  return layout.lanes[lane] ?? layout.lanes[0];
}

/**
 * Resolve a validated chart into the playable payload.
 *
 * Throws if the chart's own `songId` disagrees with the `meta` passed in — that pair is
 * the one thing this function can check about provenance and the one that would otherwise
 * make every note sit at the wrong time with no visible symptom. It also throws if the
 * author offset pushes a note (or a hold's end) outside the song.
 */
export function resolveSong({ meta, chart, travelMs, layout = REFERENCE_LAYOUT }: ResolveSongInput): PlayableSong {
  if (chart.songId !== (meta.song.split('/')[1] as SongId)) {
    fail(
      `chart is for ${JSON.stringify(chart.songId)} but the song meta is ${JSON.stringify(meta.song)} — ` +
        'resolving a chart against another song’s timing would put every note at the wrong time',
    );
  }
  if (!(travelMs > 0) || !Number.isFinite(travelMs)) {
    fail(`travelMs is ${travelMs}; a note must be on screen for a positive, finite time`);
  }

  const lengthMs = meta.schema.lengthMs;
  const offsetMs = chart.offsetMs;

  const notes: NoteInstance[] = chart.notes.map((note, index) => {
    const timeMs = note.timeMs + offsetMs;

    if (timeMs < 0 || timeMs > lengthMs) {
      fail(
        `note ${index} is at ${timeMs} ms after the chart offset ${offsetMs} ms, ` +
          `outside the song's 0–${lengthMs} ms`,
      );
    }

    const geometry = laneGeometryFor(layout, note.lane);
    const resolved: NoteInstance = {
      index,
      timeMs,
      lane: note.lane,
      type: note.type,
      geometry,
      // `target` is hoisted out of `geometry` so the hot path does no geometry: a break
      // aims at the playfield centre, every lane note at its corner ring. Both come from
      // `layout`, so on a device-width canvas the judge tests a touch against the corner
      // that is actually drawn there.
      target: note.type === 'break' ? layout.centre : hitTargetCentre(geometry),
    };

    if (note.slideDir !== undefined) resolved.slideDir = note.slideDir;

    if (note.type === 'hold') {
      // `parseChart` guarantees a hold carries `durationMs`; the `?? 0` is for the type
      // checker, and the guard below is what catches a hand-built chart that skipped the
      // validator rather than letting a zero-length hold through silently.
      const durationMs = note.durationMs ?? 0;
      if (!(durationMs > 0)) {
        fail(`note ${index} is a hold with no duration; a hold must last longer than 0 ms`);
      }
      const endTimeMs = timeMs + durationMs;
      if (endTimeMs > lengthMs) {
        fail(
          `note ${index} is a hold ending at ${endTimeMs} ms after the chart offset ${offsetMs} ms, ` +
            `past the song's ${lengthMs} ms`,
        );
      }
      resolved.endTimeMs = endTimeMs;
    }

    return resolved;
  });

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
    notes,
    countdownWindow,
    outroWindow,
  };
}
