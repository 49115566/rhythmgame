/**
 * The chart format and its load-time validator — phase 3, milestone 3.
 *
 * A chart is the authored record phase 5 writes sixteen of; phase 3 played one generated stand-in
 * while the engine was being built, and that stand-in is gone. `parseChart` is the only thing that
 * turns an `unknown` (a committed JSON file, an expander's output, a fixture) into a `Chart`, and
 * it **throws** rather than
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
 * # The lane range is derived, per note, from the live lane set — schema v2
 *
 * Until schema v2 the valid lane indices were `0 … LANE_ORDER.length − 1`: one range for the whole
 * file. Schema v2 makes the number of live lanes a function of time (`rows`), so a note's valid
 * lanes are the lanes live at `note.timeMs` — a note at 30 s in a three-lane section may only
 * author lanes 0–2.
 *
 * The failure mode of *not* doing this is silent in one direction and merely annoying in the
 * other, exactly as it was for the six-lane widening. A validator that accepted a lane that is not
 * live would resolve that note through `lanes.ts#foldLane` onto another lane, so a three-lane
 * chart authoring `lane: 4` would play the note — in a lane the author did not name, with no
 * symptom anywhere. A validator that refused a lane that *is* live turns a playable note into a
 * load error. Deriving the set per note from the same history the resolver reads is the guard for
 * both.
 *
 * `break` notes stay exempt (see the wart below): their lane carries no meaning.
 *
 * # The row timeline's own rules
 *
 * `rows` is **required and may be empty**. Empty means "the default count, always" — which is
 * every phase-3/4 chart, and is why the field is required rather than optional: an author states
 * the shape of their song even when it never changes, and a missing key is then a typo the format
 * catches rather than a chart that quietly plays six lanes forever.
 *
 * A non-empty timeline must **start at `timeMs: 0`** (otherwise the opening count would be a
 * different rule from every later change), be strictly increasing, and must not repeat a count (a
 * no-op change has no direction to swipe, so it could only ever be missed). `lanes.ts#lanesAt` is
 * the one reader of the timeline; this validator is the one place its input is constrained.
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
 * That also gives `charts:check` the validator it wants: in Node it can read
 * the `meta.json` files directly and call this same function.
 *
 * # Note order is the contract
 *
 * `parseChart` does **not** sort. Times must be strictly increasing in file order, and
 * a hand-authored chart with an out-of-order note is rejected rather than repaired.
 * Two reasons: a file whose order disagrees with its contents is a bug in whatever
 * wrote it, and the expander emits sorted output — so a silent sort here would hide a
 * non-deterministic expander instead of failing it.
 *
 * Strictly, not weakly: two notes at the same instant is unplayable, and decision 3 of
 * the phase plan is one judgement per note, which a shared timestamp makes ambiguous.
 * A chord in an authored chart is therefore still one note per `timeMs`; if that turns
 * out to be wrong, the change belongs here with this comment rewritten.
 *
 * # The one documented wart: `lane` on a break note
 *
 * `lane` is **required on every note, including `break`, and is ignored for `break`**
 * (a break is drawn at `PLAYFIELD_CENTRE` and never travels a lane). `SongMeta`'s
 * `breakSection` exists for this type; the field is still authored because a
 * rectangular record is what makes the validator's table one row per field rather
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
 * expander can self-check and `charts:check` can warn without the format
 * pretending the two are the same severity.
 */

import { DIFFICULTY_IDS, NOTE_TYPES, SONG_IDS, type DifficultyId, type NoteType, type SongId } from '@/assets/types';
import { LANE_ORDER } from '@/game/geometry';
import {
  LANES_PER_SIDE_MIN,
  isLaneCount,
  laneSetHistoryOf,
  lanesAt,
  type LaneSetChange,
} from '@/game/lanes';
import type { Chart, ChartHeader, ChartNote, RowChange, SlideDir } from '@/game/types';

/**
 * The chart schema this validator understands.
 *
 * Bumped only in lockstep with whatever writes the files: a mismatch is a failure, not
 * a tolerance, because the fields a validator does not know about are exactly the ones
 * it cannot check.
 *
 * **v2** adds the `rows` timeline and makes a note's valid lanes a function of it. The bump is
 * deliberate rather than tolerant: a v1 chart carries no timeline, and defaulting one silently
 * would let an author believe they had authored row changes they had not.
 */
export const CHART_SCHEMA_VERSION = 2;

/** `slideDir` is a closed set of two, both meaningful (outward is the default). */
const SLIDE_DIRS: readonly SlideDir[] = ['outward', 'inward'];

/**
 * `0–${…}`, built once so a rejection message cannot drift from the layout.
 *
 * Derived from `LANE_ORDER` rather than from `LANES_PER_SIDE_MAX`: that constant counts lanes on
 * **one side** of the playfield, while this is an index into the whole layout's order. `− 1`
 * because the range is inclusive of zero.
 */
const WIDEST_LANE_RANGE = `0–${LANE_ORDER.length - 1}`;

/** The keys a header may carry; anything else is a typo the validator must not ignore. */
const HEADER_KEYS: readonly string[] = [
  'schemaVersion',
  'songId',
  'difficulty',
  'level',
  'levelSuffix',
  'bpm',
  'offsetMs',
  'rows',
  'notes',
];

/** The keys a note may carry. `durationMs` and `slideDir` are type-gated, not optional-anywhere. */
const NOTE_KEYS: readonly string[] = ['timeMs', 'lane', 'type', 'durationMs', 'slideDir'];

/** The keys one entry of `rows` may carry. */
const ROW_CHANGE_KEYS: readonly string[] = ['timeMs', 'count'];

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
/* The row timeline                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Narrow `rows` to a validated timeline — schema v2.
 *
 * The rules, and why each is a rule rather than a tolerance:
 *
 * - **required and an array** — a missing timeline is a typo, and defaulting it would hide a
 *   chart that meant to author row changes from its author;
 * - **empty is legal** — it means "the default count, always", which is every phase-3/4 chart
 *   and the whole reason an author can adopt v2 without inventing changes;
 * - **the first change is at `timeMs: 0`** — otherwise the count before the first change would
 *   follow a rule (`lanesAt` falls back to the first change's set) that no later instant
 *   shares, and the song's opening would be a special case in every reader;
 * - **strictly increasing** — the same rule the notes follow, for the same reason: a timeline
 *   whose order disagrees with its contents is a bug in whatever wrote it, and a sort here would
 *   hide a non-deterministic generator;
 * - **no repeated count** — a change to the count a song is already in has no direction to
 *   swipe up or down to, so it could only ever be missed. It is an authoring error, not a no-op;
 * - **counts inside `LANES_PER_SIDE_MIN * 2 … LANE_ORDER.length`**, which is `lanes.ts`'s own
 *   definition of a lane count — one definition, not a second literal here.
 *
 * Times are checked against the song only for the *range* (0 … `lengthMs`); an authored change
 * at exactly `lengthMs` is legal and simply never has a note after it.
 */
function parseRows(value: unknown, timing: ChartTiming): RowChange[] {
  if (!Array.isArray(value)) {
    fail(`rows is not an array (${JSON.stringify(value)}); a chart must state its row timeline, even as []`);
  }

  const changes: RowChange[] = [];

  value.forEach((rawChange, index) => {
    const where = `rows[${index}]`;
    if (!isRecord(rawChange)) fail(`${where} is not an object (${JSON.stringify(rawChange)})`);
    rejectUnknownKeys(rawChange, ROW_CHANGE_KEYS, where);

    const timeMs = requireFinite(rawChange, 'timeMs', where);
    const count = requireInteger(rawChange, 'count', where);

    if (!isLaneCount(count)) {
      fail(
        `${where} has count ${count}; a lane count is an integer in ` +
          `${LANES_PER_SIDE_MIN * 2}–${LANE_ORDER.length}`,
      );
    }
    if (timeMs < 0 || timeMs > timing.lengthMs) {
      fail(`${where} is at ${timeMs} ms, outside the song's 0–${timing.lengthMs} ms`);
    }
    if (index === 0 && timeMs !== 0) {
      fail(
        `${where} is at ${timeMs} ms; a row timeline must open at 0 ms, ` +
          'so the count before the first change is not a second rule',
      );
    }

    const previous = changes[index - 1];
    if (previous !== undefined) {
      if (timeMs <= previous.timeMs) {
        fail(
          `${where} is at ${timeMs} ms, which is not after rows[${index - 1}]'s ${previous.timeMs} ms — ` +
            'a row timeline must be strictly increasing',
        );
      }
      if (count === previous.count) {
        fail(
          `${where} sets count ${count}, which is already the count from ${previous.timeMs} ms — ` +
            'a change to the count the song is already in has no direction to swipe',
        );
      }
    }

    changes.push({ timeMs, count });
  });

  return changes;
}

/* -------------------------------------------------------------------------- */
/* The header                                                                 */
/* -------------------------------------------------------------------------- */

function parseHeader(value: Record<string, unknown>, timing: ChartTiming): ChartHeader {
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

  // Schema v2's timeline. Parsed with the song's length, then carried on the header so every
  // later reader — the per-note lane range below, `song.ts`, and the session — reads one object.
  const rows = parseRows(value.rows, timing);

  const header: ChartHeader = {
    schemaVersion: CHART_SCHEMA_VERSION,
    songId: songId as SongId,
    difficulty: difficulty as DifficultyId,
    level,
    bpm,
    offsetMs,
    rows,
  };
  if (levelSuffix !== undefined) header.levelSuffix = levelSuffix;

  return header;
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                      */
/* -------------------------------------------------------------------------- */

function parseNote(value: unknown, index: number, liveHistory: readonly LaneSetChange[]): ChartNote {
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

  /*
   * `lane` is required on every note and *ignored* for `break` — see the header. It must still be
   * an integer, so a `"lane": "2"` is caught, but any integer is accepted for a break rather than a
   * lane range: the field carries no meaning there and `charts:check` is told to exempt break
   * from lane validity rather than this format inventing a constraint.
   *
   * For every other type the range is **the live lane set at this note's own time** (schema v2),
   * not the layout's width: a note in a three-lane section may author lanes 0–2. The set is derived
   * here from the same `lanesAt` the resolver folds with, so the validator cannot accept a lane the
   * run would silently fold elsewhere.
   */
  const lane = requireInteger(value, 'lane', where, index);
  if (noteType !== 'break') {
    const live = lanesAt(liveHistory, timeMs);
    // The set is a **prefix** of `LANE_ORDER` only because this phase's bridge makes it one
    // (`lanes.ts#laneSetForCount`), so `0–${n−1}` is honest today: a schema-v2 lane is a local
    // index into the live set. Phase 2 lets a chart author an arbitrary set, and this message is
    // rewritten there to name ids rather than a range.
    const liveCount = live.length;
    if (!live.includes(LANE_ORDER[lane])) {
      const range = liveCount === 1 ? '0' : `0–${liveCount - 1}`;
      fail(
        `${where} has lane ${lane}; lanes are ${range} at ${timeMs} ms, where ${liveCount} ` +
          `${liveCount === 1 ? 'row is' : 'rows are'} live` +
          (liveCount < LANE_ORDER.length ? ` (the layout has ${WIDEST_LANE_RANGE})` : ''),
        index,
      );
    }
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
function parseNotes(value: unknown, timing: ChartTiming, liveHistory: readonly LaneSetChange[]): ChartNote[] {
  if (!Array.isArray(value)) fail(`notes is not an array (${JSON.stringify(value)})`);
  if (value.length === 0) fail('notes is empty; a chart with no notes is not playable');

  const notes: ChartNote[] = [];
  let previousTimeMs: number | undefined;

  value.forEach((rawNote, index) => {
    const note = parseNote(rawNote, index, liveHistory);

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

  const header = parseHeader(value, timing);
  // The history goes to the notes as well as onto the header: a note's valid lanes are a function
  // of the live set at its own instant, and reading the *parsed* timeline is what guarantees the
  // validator and `lanes.ts#lanesAt` agree about it. Converted once here rather than per note.
  const liveHistory = laneSetHistoryOf(header.rows);
  const notes = parseNotes(value.notes, timing, liveHistory);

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
