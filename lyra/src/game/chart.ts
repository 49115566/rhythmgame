/**
 * The chart format and its load-time validator — phase 3, milestone 3.
 *
 * A chart is the authored record phase 4 writes 16 of and this phase plays one of.
 * `parseChart` is the only thing that turns an `unknown` (a committed JSON file, a
 * generator's output, a fixture) into a `Chart`, and it **throws** rather than
 * returning a partial result.
 *
 * # Why this throws instead of drawing nothing
 *
 * The discipline is `lyra/src/assets/atlas.ts`'s, deliberately and for the same
 * reason: a wrong chart is an authoring bug, and the place to find it is load, where
 * the message can name the offending note — not the playfield, where a note that
 * never appears looks like a missed input. So every note-level failure names the
 * note's index in the file (`chart: note 37 has lane 6; lanes are 0–5`), which is the
 * number a person editing the JSON counts to.
 *
 * # The lane range is derived, not written down
 *
 * The valid lane indices are `0 … LANE_ORDER.length − 1`, taken from `@/game/geometry`, so the
 * six-lane layout widened the format without a second place to update. Before that the range was
 * a literal `[0, 1, 2, 3]`, and the failure mode of leaving it behind is silent in the direction
 * that matters: a validator that refuses a lane the geometry supports turns a playable note into a
 * load error, while a validator that *accepts* too wide a range resolves the note onto lane 0's
 * geometry through `song.ts#laneGeometryFor`'s fallback and draws it in the wrong place with no
 * symptom at all. One definition of "how many lanes" is the guard for both.
 *
 * # Why the timing comes in as an argument
 *
 * The milestone's rule is "times inside `SONGS[songId].meta.schema.lengthMs`", and
 * that rule is right. The *coupling* is not: `@/assets/registry` calls
 * `require('../../assets/audio/songs/neon-skyline.m4a')`, which in Node reads an AAC
 * file as JavaScript and throws. So a `chart.ts` that imported `SONGS` could not be
 * imported by `chart.test.ts` at all, and this milestone's central test would be
 * impossible to write. `parseChart(value, timing)` takes the two facts it needs —
 * `lengthMs` and the break section — from the caller's `SongMeta` instead. Every
 * check the milestone names still happens; the module just does not reach for the
 * registry to get the numbers.
 *
 * That also gives phase 4's `charts:check` the validator it wants: in Node it can read
 * the `meta.json` files directly and call this same function.
 *
 * # Note order is the contract
 *
 * `parseChart` does **not** sort. Times must be strictly increasing in file order, and
 * a hand-authored chart with an out-of-order note is rejected rather than repaired.
 * Two reasons: a file whose order disagrees with its contents is a bug in whatever
 * wrote it, and the placeholder generator emits sorted output — so a silent sort here
 * would hide a non-deterministic generator instead of failing it.
 *
 * Strictly, not weakly: two notes at the same instant is unplayable, and decision 3 of
 * the phase plan is one judgement per note, which a shared timestamp makes ambiguous.
 * A chord in a phase-4 chart is therefore still one note per `timeMs`; if that turns
 * out to be wrong, the change belongs here with this comment rewritten.
 *
 * # The one documented wart: `lane` on a break note
 *
 * `lane` is **required on every note, including `break`, and is ignored for `break`**
 * (a break is drawn at `PLAYFIELD_CENTRE` and never travels a lane). `SongMeta`'s
 * `breakSection` exists for this type; the field is still authored because a
 * rectangular record is what makes phase 4's validator table one row per field rather
 * than a per-type field matrix. The validator is told to **exempt `break` from
 * lane-validity checking** — it must still be present and an integer, but any integer
 * passes — instead of the format carrying an optional `lane` that every consumer would
 * then have to narrow.
 *
 * # What is not an error
 *
 * A `break` note outside `meta.breakSection` is *permitted* (the milestone is explicit
 * that break is "permitted anywhere but intended inside `breakSection`"), so the
 * loader does not forbid it. `breakNotesOutsideSection` reports it instead, so the
 * generator can self-check and phase 4's validator can warn without the format
 * pretending the two are the same severity.
 */

import { DIFFICULTY_IDS, NOTE_TYPES, SONG_IDS, type DifficultyId, type NoteType, type SongId } from '@/assets/types';
import { LANE_ORDER } from '@/game/geometry';
import type { Chart, ChartHeader, ChartNote, SlideDir } from '@/game/types';

/**
 * The chart schema this validator understands.
 *
 * Bumped only in lockstep with whatever writes the files: a mismatch is a failure, not
 * a tolerance, because the fields a validator does not know about are exactly the ones
 * it cannot check.
 */
export const CHART_SCHEMA_VERSION = 1;

/** `slideDir` is a closed set of two, both meaningful (outward is the default). */
const SLIDE_DIRS: readonly SlideDir[] = ['outward', 'inward'];

/**
 * Lane indices a chart may author, **derived from `LANE_ORDER`** rather than written out.
 *
 * A literal `[0, 1, 2, 3]` lived here until the six-lane layout widened the format, and it is
 * exactly the kind of constant that lies: the layout gained two lanes and this validator kept
 * accepting only four, so a valid chart would have been refused by a message naming a range the
 * geometry no longer had. Deriving it means "how many lanes" has one definition
 * (`@/game/geometry#LANE_ORDER`) and `LaneIndex` is exactly this set.
 *
 * `@/game/geometry` is pure and Node-loadable — its only imports are `@/design/canvas`,
 * `@/assets/types` as a type and `./tuning` — which is what lets `chart.test.ts` keep running
 * under `node --test`.
 */
const LANE_INDICES: readonly number[] = LANE_ORDER.map((_, index) => index);

/** `0–${LANE_INDICES.length - 1}`, built once so the rejection message cannot drift from the range. */
const LANE_RANGE = `0–${LANE_INDICES.length - 1}`;

/** The keys a header may carry; anything else is a typo the validator must not ignore. */
const HEADER_KEYS: readonly string[] = [
  'schemaVersion',
  'songId',
  'difficulty',
  'level',
  'levelSuffix',
  'bpm',
  'offsetMs',
  'notes',
];

/** The keys a note may carry. `durationMs` and `slideDir` are type-gated, not optional-anywhere. */
const NOTE_KEYS: readonly string[] = ['timeMs', 'lane', 'type', 'durationMs', 'slideDir'];

/**
 * What the loader needs from the song the chart claims to belong to.
 *
 * Taken from `SongMeta` rather than from the registry — see the header. `breakSection`
 * is `null` for a song with no break (the menu loop); a chart with a break note for
 * such a song is still valid, it is simply never *inside* a section that does not exist.
 */
export type ChartTiming = {
  /** `meta.schema.lengthMs` — the authoritative song length every note must sit within. */
  lengthMs: number;
  /** `meta.breakSection`, or `null` when the song has none. */
  breakSection: { startMs: number; endMs: number } | null;
};

/**
 * A parse failure, carrying the note index when the failure is about a note.
 *
 * `noteIndex` is `undefined` for a header-level failure, which is how a caller can tell
 * "the file is wrong" from "note 37 of the file is wrong" without parsing the message.
 */
export class ChartValidationError extends Error {
  /** Index into `notes` of the offending note, or `undefined` for a header failure. */
  readonly noteIndex: number | undefined;

  constructor(message: string, noteIndex?: number) {
    super(`chart: ${message}`);
    this.name = 'ChartValidationError';
    this.noteIndex = noteIndex;
  }
}

/* -------------------------------------------------------------------------- */
/* Narrowing helpers                                                          */
/* -------------------------------------------------------------------------- */

function fail(message: string, noteIndex?: number): never {
  throw new ChartValidationError(message, noteIndex);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A finite number. `NaN` and the infinities are never a legitimate chart value. */
function requireFinite(
  source: Record<string, unknown>,
  key: string,
  where: string,
  noteIndex?: number,
): number {
  const value = source[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${where} has a non-finite ${key} (${JSON.stringify(value)})`, noteIndex);
  }
  return value;
}

function requireInteger(
  source: Record<string, unknown>,
  key: string,
  where: string,
  noteIndex?: number,
): number {
  const value = source[key];
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    fail(`${where} has a non-integer ${key} (${JSON.stringify(value)})`, noteIndex);
  }
  return value;
}

function requireString(
  source: Record<string, unknown>,
  key: string,
  where: string,
  noteIndex?: number,
): string {
  const value = source[key];
  if (typeof value !== 'string' || value.length === 0) {
    fail(`${where} has no ${key}`, noteIndex);
  }
  return value;
}

/**
 * Reject a key the format does not define, naming it.
 *
 * Phase 4 hand-authors fifteen more charts, and `"duration"` for `"durationMs"` is the
 * exact class of mistake that a permissive reader would silently ignore — the note
 * would then be a tap that nobody meant to write. `atlas.ts` rejects extra skins for
 * the same reason.
 */
function rejectUnknownKeys(
  source: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
  noteIndex?: number,
): void {
  const extra = Object.keys(source).filter(key => !allowed.includes(key));
  if (extra.length > 0) {
    fail(`${where} has unknown key(s) ${extra.map(key => JSON.stringify(key)).join(', ')}`, noteIndex);
  }
}

/* -------------------------------------------------------------------------- */
/* The header                                                                 */
/* -------------------------------------------------------------------------- */

function parseHeader(value: Record<string, unknown>): ChartHeader {
  const schemaVersion = requireInteger(value, 'schemaVersion', 'header');
  if (schemaVersion !== CHART_SCHEMA_VERSION) {
    fail(
      `schemaVersion is ${schemaVersion}; expected ${CHART_SCHEMA_VERSION}. ` +
        'The chart format changed and this validator has not — fix them together.',
    );
  }

  const songId = requireString(value, 'songId', 'header');
  if (!(SONG_IDS as readonly string[]).includes(songId)) {
    fail(`songId is ${JSON.stringify(songId)}; expected one of ${SONG_IDS.map(id => JSON.stringify(id)).join(', ')}`);
  }

  const difficulty = requireString(value, 'difficulty', 'header');
  if (!(DIFFICULTY_IDS as readonly string[]).includes(difficulty)) {
    fail(
      `difficulty is ${JSON.stringify(difficulty)}; expected one of ` +
        DIFFICULTY_IDS.map(id => JSON.stringify(id)).join(', '),
    );
  }

  // A level is the medallion's number, not the tier: `13+` is `level: 13, levelSuffix: '+'`.
  const level = requireInteger(value, 'level', 'header');
  if (level <= 0) fail(`level is ${level}; a level is a positive number`);

  let levelSuffix: string | undefined;
  if (value.levelSuffix !== undefined) {
    levelSuffix = requireString(value, 'levelSuffix', 'header');
  }

  const bpm = requireFinite(value, 'bpm', 'header');
  if (bpm <= 0) fail(`bpm is ${bpm}; a tempo is positive`);

  const offsetMs = requireFinite(value, 'offsetMs', 'header');

  const header: ChartHeader = {
    schemaVersion: CHART_SCHEMA_VERSION,
    songId: songId as SongId,
    difficulty: difficulty as DifficultyId,
    level,
    bpm,
    offsetMs,
  };
  if (levelSuffix !== undefined) header.levelSuffix = levelSuffix;

  return header;
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                      */
/* -------------------------------------------------------------------------- */

function parseNote(value: unknown, index: number): ChartNote {
  const where = `note ${index}`;
  if (!isRecord(value)) fail(`${where} is not an object (${JSON.stringify(value)})`, index);

  rejectUnknownKeys(value, NOTE_KEYS, where, index);

  const timeMs = requireFinite(value, 'timeMs', where, index);

  const type = requireString(value, 'type', where, index);
  if (!(NOTE_TYPES as readonly string[]).includes(type)) {
    fail(
      `${where} has type ${JSON.stringify(type)}; expected one of ${NOTE_TYPES.join(', ')}`,
      index,
    );
  }
  const noteType = type as NoteType;

  // `lane` is required on every note and *ignored* for `break` — see the header. It must
  // still be an integer, so a `"lane": "2"` is caught, but any integer is accepted for a
  // break rather than a lane range: the field carries no meaning there and phase 4's validator is
  // told to exempt break from lane validity rather than this format inventing a constraint.
  const lane = requireInteger(value, 'lane', where, index);
  if (noteType !== 'break' && !LANE_INDICES.includes(lane)) {
    fail(`${where} has lane ${lane}; lanes are ${LANE_RANGE}`, index);
  }

  const note: ChartNote = { timeMs, lane: lane as ChartNote['lane'], type: noteType };

  // `durationMs` and `slideDir` are each present on exactly one note type and rejected on
  // every other one. "Only" as well as "present" is the half that catches a copy-pasted
  // hold record edited to a tap but not fully.
  if (noteType === 'hold') {
    const durationMs = requireFinite(value, 'durationMs', `${where} (a hold)`, index);
    if (durationMs <= 0) fail(`${where} is a hold with durationMs ${durationMs}; a hold lasts longer than 0 ms`, index);
    note.durationMs = durationMs;
  } else if (value.durationMs !== undefined) {
    fail(`${where} is a ${noteType} with a durationMs; only a hold has a duration`, index);
  }

  if (noteType === 'slide') {
    const slideDir = requireString(value, 'slideDir', `${where} (a slide)`, index);
    if (!(SLIDE_DIRS as readonly string[]).includes(slideDir)) {
      fail(
        `${where} has slideDir ${JSON.stringify(slideDir)}; expected one of ${SLIDE_DIRS.map(dir => JSON.stringify(dir)).join(', ')}`,
        index,
      );
    }
    note.slideDir = slideDir as SlideDir;
  } else if (value.slideDir !== undefined) {
    fail(`${where} is a ${noteType} with a slideDir; only a slide has a direction`, index);
  }

  return note;
}

/**
 * Every note's time inside the song, in file order, strictly increasing.
 *
 * The range check is inclusive on both ends: `0` is the song's first frame and
 * `lengthMs` is its last, and a note exactly on the end is playable (the OUTRO's lead
 * could legitimately be intended that way) while a note past it would spawn after the
 * audio has stopped.
 *
 * A hold's *end* is checked too — `timeMs + durationMs`, which `parseChart` knows
 * without the offset. A hold that rings past the song would otherwise be judged
 * un-finishable: the body would outlive the music.
 */
function parseNotes(value: unknown, timing: ChartTiming): ChartNote[] {
  if (!Array.isArray(value)) fail(`notes is not an array (${JSON.stringify(value)})`);
  if (value.length === 0) fail('notes is empty; a chart with no notes is not playable');

  const notes: ChartNote[] = [];
  let previousTimeMs: number | undefined;

  value.forEach((rawNote, index) => {
    const note = parseNote(rawNote, index);

    if (note.timeMs < 0 || note.timeMs > timing.lengthMs) {
      fail(
        `note ${index} is at ${note.timeMs} ms, outside the song's 0–${timing.lengthMs} ms`,
        index,
      );
    }
    if (note.durationMs !== undefined && note.timeMs + note.durationMs > timing.lengthMs) {
      fail(
        `note ${index} is a hold ending at ${note.timeMs + note.durationMs} ms, ` +
          `past the song's ${timing.lengthMs} ms`,
        index,
      );
    }
    if (previousTimeMs !== undefined && note.timeMs <= previousTimeMs) {
      fail(
        `note ${index} is at ${note.timeMs} ms, which is not after note ${index - 1}'s ${previousTimeMs} ms — ` +
          'a chart’s notes must be strictly increasing in file order',
        index,
      );
    }

    previousTimeMs = note.timeMs;
    notes.push(note);
  });

  return notes;
}

/* -------------------------------------------------------------------------- */
/* The record                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Narrow an arbitrary value to a `Chart`, or throw with the offending note index.
 *
 * `timing` is the song's own numbers (`SongMeta`'s `lengthMs` and `breakSection`) — see
 * the header for why it is an argument rather than an import.
 *
 * This does not apply `offsetMs`; that is `song.ts`'s job at resolve time. It does mean
 * a nonzero offset is the one way a note can leave the song after this function has
 * accepted it, which is why `resolveSong` re-checks the shifted times.
 */
export function parseChart(value: unknown, timing: ChartTiming): Chart {
  if (!isRecord(value)) fail(`a chart is an object, not ${JSON.stringify(value)}`);

  rejectUnknownKeys(value, HEADER_KEYS, 'chart header');

  const header = parseHeader(value);
  const notes = parseNotes(value.notes, timing);

  return { ...header, notes };
}

/**
 * Indices of the `break` notes that sit outside the song's break section.
 *
 * Explicitly **not** a parse failure: the milestone says break notes are "permitted
 * anywhere but intended inside `breakSection`". So the loader accepts them and this
 * reports them, which is what the generator self-checks and what a phase-4 validator
 * wants to print. A song with no break section returns every break note's index.
 */
export function breakNotesOutsideSection(chart: Chart, timing: ChartTiming): number[] {
  const section = timing.breakSection;
  const outside: number[] = [];
  chart.notes.forEach((note, index) => {
    if (note.type !== 'break') return;
    if (!section || note.timeMs < section.startMs || note.timeMs > section.endMs) {
      outside.push(index);
    }
  });
  return outside;
}
