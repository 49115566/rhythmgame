/**
 * The registry binding: the one module where a committed chart meets the asset registry
 * — phase 3, milestone 3; every pair filled in phase 5, milestone 8.
 *
 * This file is **one beyond its milestone's declared file list**, and deliberately so
 * (phase 3, milestone 3, which introduced it). The milestone says `song.ts` resolves
 * "`SONGS[songId]`'s audio module and `meta`, the chart, `travelMs`, and a `NoteInstance[]`".
 * That payload is right, but the two halves of it have opposite testing needs:
 *
 * - `@/assets/registry` calls `require('../../assets/audio/songs/neon-skyline.m4a')`,
 *   which in Node reads an AAC file as JavaScript and throws. Any module importing it is
 *   unimportable from `chart.test.ts`, and decision 1 of the phase plan is that every
 *   engine decision is testable in Node.
 * - The chart format, the offset arithmetic and the derived windows are exactly the
 *   things a test should pin.
 *
 * So the split is by *reachability*, not by topic: `song.ts` is pure (it takes `meta` and
 * `chart` and returns `PlayableSong`), and this module is the only one that imports the
 * registry and the committed chart JSON. What the milestone asked `song.ts` to produce is
 * produced — just here, in `loadPlayableSong`, which is `resolveSong`'s output plus the
 * audio handle.
 *
 * # Why the charts are parsed at module load
 *
 * The same reasoning as `lyra/src/assets/atlas.ts`, and for the same reason: a wrong
 * chart is an authoring bug, and the place to find it is app start, where it is a red box
 * naming the note index — not the playfield, where a note that never appears looks like a
 * missed input. `parseChart` runs once per committed chart the first time this module is
 * imported.
 *
 * If the sixteen charts make that startup work measurable, the fix is a lazy cache
 * keyed on `(songId, difficulty)` with the same throwing behaviour on first use; that is
 * a change to this file alone, and the error it throws is already the loud one.
 *
 * # Every pair is filled, and the refusal remains for a file that goes missing
 *
 * All **sixteen** song × difficulty pairs ship a hand-authored chart — four tiers on
 * Neon Skyline, Bloom Theory, Overclock and Pixel Heart — so no pair is missing and
 * `loadPlayableSong`'s `MissingChartError` branch is unreachable from the shipped record.
 *
 * It stays, deliberately. The record is still `Partial`, because the failure it describes
 * has not gone away: a chart file removed by a later refactor, or a slot forgotten while a
 * pair is moved, should still fail here — loudly, naming the pair — rather than reach the
 * playfield as a note list that is silently short or a route that crashes. Phase 3's
 * generated chart is gone as of phase 5 milestone 8; this is the guard that
 * outlived it.
 */

import bloomTheoryEasy from '../../charts/bloom-theory/bloom-theory.easy.json';
import bloomTheoryExpert from '../../charts/bloom-theory/bloom-theory.expert.json';
import bloomTheoryHard from '../../charts/bloom-theory/bloom-theory.hard.json';
import bloomTheoryNormal from '../../charts/bloom-theory/bloom-theory.normal.json';
import neonSkylineEasy from '../../charts/neon-skyline/neon-skyline.easy.json';
import neonSkylineExpert from '../../charts/neon-skyline/neon-skyline.expert.json';
import neonSkylineHard from '../../charts/neon-skyline/neon-skyline.hard.json';
import neonSkylineNormal from '../../charts/neon-skyline/neon-skyline.normal.json';
import overclockEasy from '../../charts/overclock/overclock.easy.json';
import overclockExpert from '../../charts/overclock/overclock.expert.json';
import overclockHard from '../../charts/overclock/overclock.hard.json';
import overclockNormal from '../../charts/overclock/overclock.normal.json';
import pixelHeartEasy from '../../charts/pixel-heart/pixel-heart.easy.json';
import pixelHeartExpert from '../../charts/pixel-heart/pixel-heart.expert.json';
import pixelHeartHard from '../../charts/pixel-heart/pixel-heart.hard.json';
import pixelHeartNormal from '../../charts/pixel-heart/pixel-heart.normal.json';

import { SONGS } from '@/assets/registry';
import type { AssetModule, DifficultyId, SongId } from '@/assets/types';
import { parseChart } from '@/game/chart';
import type { GameplayLayout } from '@/game/geometry';
import { chartTimingOf, resolveSong, type PlayableSong } from '@/game/song';
import type { Chart } from '@/game/types';

/**
 * The chart files this build ships, keyed the way the app asks for them.
 *
 * Sixteen hand-authored entries — all four tiers on all four songs, authored in phase 5 and
 * formatted by `tools/charts/authoring.mjs` from the schedules beside it. Phase 3's generated
 * placeholder is gone; there is no pair this record cannot answer.
 *
 * Deliberately `Partial`: the type is what the refusal is built on, and `loadPlayableSong` throws
 * `MissingChartError` rather than returning `undefined`. A chart file removed by a later refactor
 * should still fail here, naming the pair, rather than reach the playfield as a shorter note list
 * or a route that crashes.
 */
const CHART_SOURCES: Record<SongId, Partial<Record<DifficultyId, unknown>>> = {
  // Every tier on every song is a hand-authored chart
  // (`tools/charts/schedules/<song>.<tier>.mjs`).
  'neon-skyline': {
    easy: neonSkylineEasy,
    normal: neonSkylineNormal,
    hard: neonSkylineHard,
    expert: neonSkylineExpert,
  },
  'bloom-theory': {
    easy: bloomTheoryEasy,
    normal: bloomTheoryNormal,
    hard: bloomTheoryHard,
    expert: bloomTheoryExpert,
  },
  overclock: {
    easy: overclockEasy,
    normal: overclockNormal,
    hard: overclockHard,
    expert: overclockExpert,
  },
  'pixel-heart': {
    easy: pixelHeartEasy,
    normal: pixelHeartNormal,
    hard: pixelHeartHard,
    expert: pixelHeartExpert,
  },
};

/**
 * A chart and the song it belongs to, refused when this build has no such chart.
 *
 * Carries the pair rather than only a message, so a caller can offer a fallback without
 * parsing English — the same shape `ChartValidationError` uses for its note index.
 */
export class MissingChartError extends Error {
  readonly songId: SongId;
  readonly difficulty: DifficultyId;

  constructor(songId: SongId, difficulty: DifficultyId) {
    super(
      `chart not in this build: ${songId} / ${difficulty}. ` +
        'Every song × difficulty pair ships a hand-authored chart, so this is a wiring fault ' +
        '(a slot missing from CHART_SOURCES) or a deleted chart file — not a pair this build ' +
        'is waiting to author.',
    );
    this.name = 'MissingChartError';
    this.songId = songId;
    this.difficulty = difficulty;
  }
}

/**
 * The parsed charts, walked from `CHART_SOURCES` rather than from whatever the object
 * happens to hold — so a pair added to the record is validated here and a pair removed
 * is absent from the result, which is the direction that matters.
 */
const CHARTS: Record<SongId, Partial<Record<DifficultyId, Chart>>> = (() => {
  const parsed: Record<SongId, Partial<Record<DifficultyId, Chart>>> = {
    'neon-skyline': {},
    'bloom-theory': {},
    overclock: {},
    'pixel-heart': {},
  };

  for (const songId of Object.keys(CHART_SOURCES) as SongId[]) {
    for (const [difficulty, raw] of Object.entries(CHART_SOURCES[songId])) {
      if (raw === undefined) continue;
      // The song's own numbers come from `meta` — the same two values `charts:check` reads
      // out of the `meta.json` files, via the same helper.
      const chart = parseChart(raw, chartTimingOf(SONGS[songId].meta));
      // A chart that names a different song or tier than the key it is filed under would
      // otherwise play one chart while the screen says another.
      if (chart.songId !== songId || chart.difficulty !== difficulty) {
        throw new Error(
          `playable: the chart filed under ${songId} / ${difficulty} claims to be ` +
            `${chart.songId} / ${chart.difficulty} — a chart's header and its key must agree`,
        );
      }
      parsed[songId][difficulty as DifficultyId] = chart;
    }
  }

  return parsed;
})();

/** A resolved song plus the audio handle `expo-audio`'s player takes. */
export type LoadedSong = PlayableSong & { audio: AssetModule };

/** The chart for a pair, or `undefined` when this build has none. */
export function chartFor(songId: SongId, difficulty: DifficultyId): Chart | undefined {
  return CHARTS[songId][difficulty];
}

/**
 * Resolve a song and a chart into everything the gameplay route needs — or throw
 * `MissingChartError` when this build has no chart for the pair.
 *
 * `travelMs` comes from the note-speed setting through `tuning.ts` (milestone 4); this
 * module does not derive it, for the same reason `song.ts` does not.
 *
 * `layout` is optional and forwarded straight to `resolveSong`, so a caller that does not
 * know the canvas width gets the reference layout and every phase-3 call site keeps
 * working. `game.tsx` passes `gameplayLayout(metrics.canvas.width)`.
 *
 * `playerOffsetMs` is milestone 11's addition, and it follows the same additive discipline:
 * optional and last, so every existing call site means what it meant. It is the player's
 * Offset setting, forwarded to `resolveSong` where it is summed with the chart's author
 * offset into one shift. **This file is one beyond milestone 11's declared list** and cannot
 * be avoided: `app/game.tsx` reaches `resolveSong` only through here, and resolving in the
 * route would mean importing the charts and the registry into `/game` — the coupling this
 * module exists to prevent (see the header).
 */
export function loadPlayableSong(
  songId: SongId,
  difficulty: DifficultyId,
  travelMs: number,
  layout?: GameplayLayout,
  playerOffsetMs = 0,
): LoadedSong {
  const chart = chartFor(songId, difficulty);
  if (chart === undefined) throw new MissingChartError(songId, difficulty);

  const song = SONGS[songId];
  return {
    audio: song.audio,
    ...resolveSong({ meta: song.meta, chart, travelMs, layout, playerOffsetMs }),
  };
}
