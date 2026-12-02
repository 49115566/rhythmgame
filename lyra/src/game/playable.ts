/**
 * The registry binding: the one module where a committed chart meets the asset registry
 * — phase 3, milestone 3.
 *
 * This file is **one beyond the milestone's declared file list**, and deliberately so.
 * The milestone says `song.ts` resolves "`SONGS[songId]`'s audio module and `meta`, the
 * chart, `travelMs`, and a `NoteInstance[]`". That payload is right, but the two halves
 * of it have opposite testing needs:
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
 * If phase 4's sixteen charts make that startup work measurable, the fix is a lazy cache
 * keyed on `(songId, difficulty)` with the same throwing behaviour on first use; that is
 * a change to this file alone, and the error it throws is already the loud one.
 *
 * # Every pair without a chart has a named refusal
 *
 * This phase ships thirteen charts now — hand-authored Easy, Normal and Hard charts on all four songs
 * (Neon Skyline, Bloom Theory, Overclock, Pixel Heart), plus Neon Skyline Expert, which is still the phase
 * 3 placeholder — so three of the sixteen song × difficulty pairs have none: the other three Experts.
 * `loadPlayableSong` throws `MissingChartError` for those rather than returning `undefined`, because
 * milestone 7's stand-in Song Select draws all sixteen buttons: the moment a player taps Bloom Theory on
 * Expert, the honest result is a named error the caller can turn into "not in this build", not a blank
 * gameplay screen.
 */

import bloomTheoryEasy from '../../charts/bloom-theory/bloom-theory.easy.json';
import bloomTheoryHard from '../../charts/bloom-theory/bloom-theory.hard.json';
import bloomTheoryNormal from '../../charts/bloom-theory/bloom-theory.normal.json';
import neonSkylineEasy from '../../charts/neon-skyline/neon-skyline.easy.json';
import neonSkylineHard from '../../charts/neon-skyline/neon-skyline.hard.json';
import neonSkylineNormal from '../../charts/neon-skyline/neon-skyline.normal.json';
import overclockEasy from '../../charts/overclock/overclock.easy.json';
import overclockHard from '../../charts/overclock/overclock.hard.json';
import overclockNormal from '../../charts/overclock/overclock.normal.json';
import pixelHeartEasy from '../../charts/pixel-heart/pixel-heart.easy.json';
import pixelHeartHard from '../../charts/pixel-heart/pixel-heart.hard.json';
import pixelHeartNormal from '../../charts/pixel-heart/pixel-heart.normal.json';
import placeholderNeonSkylineExpert from '../../charts/placeholder/neon-skyline.expert.json';

import { SONGS } from '@/assets/registry';
import type { AssetModule, DifficultyId, SongId } from '@/assets/types';
import { parseChart } from '@/game/chart';
import type { GameplayLayout } from '@/game/geometry';
import { chartTimingOf, resolveSong, type PlayableSong } from '@/game/song';
import type { Chart } from '@/game/types';

/**
 * The chart files this build ships, keyed the way the app asks for them.
 *
 * Thirteen entries today: hand-authored Easy, Normal and Hard charts on all four songs, and Neon Skyline
 * Expert. Phase 4 fills the record with the 16 hand-authored charts at `lyra/charts/` — which is also the
 * point at which `placeholder/` should be dropped from it, so the placeholder cannot quietly outlive the
 * phase that made it.
 *
 * Deliberately `Partial`: a missing pair is the normal state of this phase, not an
 * anomaly, and `Record<…, Chart>` would make "Bloom Theory Expert" a `typecheck` failure
 * for a build that is supposed to say so at run time instead.
 */
const CHART_SOURCES: Record<SongId, Partial<Record<DifficultyId, unknown>>> = {
  // Easy, Normal and Hard are hand-authored charts on every song
  // (`tools/charts/schedules/<song>.<tier>.mjs`); Neon Skyline's Expert is still phase 3's generated
  // placeholder. They coexist deliberately until milestone 8 deletes the placeholder, so the same song is
  // playable at all four tiers while the other three Experts are authored.
  'neon-skyline': {
    easy: neonSkylineEasy,
    normal: neonSkylineNormal,
    hard: neonSkylineHard,
    expert: placeholderNeonSkylineExpert,
  },
  'bloom-theory': { easy: bloomTheoryEasy, normal: bloomTheoryNormal, hard: bloomTheoryHard },
  overclock: { easy: overclockEasy, normal: overclockNormal, hard: overclockHard },
  'pixel-heart': { easy: pixelHeartEasy, normal: pixelHeartNormal, hard: pixelHeartHard },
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
      `chart not in this phase: ${songId} / ${difficulty}. ` +
        'Phase 3 ships one placeholder chart (neon-skyline / expert); phase 4 authors the rest.',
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
      // The song's own numbers come from `meta` — the same two values phase 4's Node-side
      // validator will read out of the `meta.json` files, via the same helper.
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
 */
export function loadPlayableSong(
  songId: SongId,
  difficulty: DifficultyId,
  travelMs: number,
  layout?: GameplayLayout,
): LoadedSong {
  const chart = chartFor(songId, difficulty);
  if (chart === undefined) throw new MissingChartError(songId, difficulty);

  const song = SONGS[songId];
  return {
    audio: song.audio,
    ...resolveSong({ meta: song.meta, chart, travelMs, layout }),
  };
}
