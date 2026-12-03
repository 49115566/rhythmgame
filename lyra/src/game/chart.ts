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
 * note's index in the file (`chart: note 37 has no lane`), which is the
 * number a person editing the JSON counts to.
 *
 * # A lane is a name, not an index — schema v3
 *
 * v2 made the number of live lanes a function of time and had a note author a *local* index into
 * the lanes live at its own instant. v3 names the lane: `lane` and `toLane` are `LaneId`s, the
 * layout draws six of them, and the header states only the **opening set** (`lanes`, in effect from
 * 0 ms).
 *
 * The one lane-shaped rejection left is "an id the layout does not draw". A note on a lane the
 * opening set does not list is **legal**: a lane change closes a lane for the rest of the song, and
 * a note authored on a closed lane is folded onto the nearest open lane on the same side
 * (`lanes.ts#foldLane`, §3.3) rather than refused. That is a deliberate loosening of v2's
 * per-note range rule (D6) — the fold *is* the behaviour, and a validator that refused the file
 * instead would take the fallback away from every player who misses a lane change. The cost is
 * that a typo'd-but-real id now folds silently instead of failing, which is why the acceptance is
 * asserted rather than left implicit.
 *
 * The authoring constraints live in one place, `lanes.ts#laneInvariantFindings` (§4.3: no arc
 * across the centre, a closing arc's start is not its side's last open lane, a closing arc never
 * ends closed), and are **not** re-spelled here (D5). This file checks the *format*: that the ids
 * exist, that a `laneChange` carries a real arc, and that the opening set is a lane set.
 *
 * # The opening lane set's own rules
 *
 * `lanes` is **required** and must name at least one lane per side (`LANE_SIDES`): a chart with a
 * side closed entirely would have no target there at all, so it is not a chart the game can play.
 * It is 2–6 entries, every one an id the layout draws, with no duplicates. A missing key is a typo
 * the format catches rather than a chart that quietly opens every lane.
 *
 * The duplicate rule is checked on the **raw array**, before normalisation, because `laneSetOf`
 * dedupes and drops by design (`lanes.ts:154`) — validating after it would turn a repeated id into
 * a pass. The order an author writes is not constrained: this reader normalises to `LANE_ORDER`
 * order through `laneSetOf` (D7), so every later reader sees one canonical set and the determinism
 * claim ("two players hold byte-identical note arrays") has an order to mean.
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
 * than a per-type field matrix. The validator **exempts `break` from lane membership** —
 * its lane must still be an id `LANE_ORDER` knows, but it need not appear in the header's
 * `lanes` — instead of the format carrying an optional `lane` that every consumer would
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
import { LANE_ORDER, type LaneId } from '@/game/geometry';
import { LANE_SIDES, LANE_SET_SIZES, LANES_PER_SIDE_MIN, laneSetOf, type LaneSet } from '@/game/lanes';
import type { Chart, ChartHeader, ChartNote } from '@/game/types';

/**
 * The chart schema this validator understands.
 *
 * Bumped only in lockstep with whatever writes the files: a mismatch is a failure, not
 * a tolerance, because the fields a validator does not know about are exactly the ones
 * it cannot check.
 *
 * **v3** removes the `rows` count timeline and `slideDir`, and replaces them with lane ids: the
 * header states its opening lane **set** (`lanes`), and the third note type is `laneChange`,
 * carrying a `toLane` it arcs to. The bump is deliberate rather than tolerant: a v2 chart's
 * `rows`/`slide`/`slideDir` are not fields v3 can guess at, so the message below names the rename
 * rather than claiming the file is malformed.
 */
export const CHART_SCHEMA_VERSION = 3;

/** The keys a header may carry; anything else is a typo the validator must not ignore. */
const HEADER_KEYS: readonly string[] = [
  'schemaVersion',
  'songId',
  'difficulty',
  'level',
  'levelSuffix',
  'bpm',
  'offsetMs',
  'lanes',
  'notes',
];

/** The keys a note may carry. `durationMs` and `toLane` are type-gated, not optional-anywhere. */
const NOTE_KEYS: readonly string[] = ['timeMs', 'lane', 'type', 'durationMs', 'toLane'];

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

/**
 * Narrow one value to a lane id the layout draws.
 *
 * One spelling of the rule, shared by `parseLanes` and `parseNote`, because "an id
 * `LANE_ORDER` knows" is the *only* lane-shaped rejection v3 keeps (D5/D6): membership in
 * a chart's opening set and every §4.3 authoring constraint belong to the model, not the
 * file. `JSON.stringify` on the value so `"left"` and a bare `left` are told apart.
 */
function requireLaneId(
  value: unknown,
  where: string,
  key: string,
  noteIndex?: number,
): LaneId {
  if (typeof value !== 'string' || value.length === 0) {
    fail(`${where} has no ${key}`, noteIndex);
  }
  if (!(LANE_ORDER as readonly string[]).includes(value)) {
    fail(
      `${where} has ${key} ${JSON.stringify(value)}; expected one of ` +
        LANE_ORDER.map(id => JSON.stringify(id)).join(', '),
      noteIndex,
    );
  }
  return value as LaneId;
}

/* -------------------------------------------------------------------------- */
/* The opening lane set                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Narrow `lanes` to the opening lane set — schema v3's replacement for v2's row timeline.
 *
 * The rules, and why each is a rule rather than a tolerance:
 *
 * - **required and an array** — a missing opening set is a typo, and defaulting it to every lane
 *   would hide a chart that meant to open narrow from its author;
 * - **2–6 entries**, from `LANE_SET_SIZES` rather than a second literal — that is `lanes.ts`'s own
 *   definition of a lane-set size, and the smallest legal set is one lane on each side;
 * - **every entry a lane id** (`requireLaneId`) — the one id-shaped rule the format keeps;
 * - **no duplicates, checked on the raw array** — a repeated id is an authoring error, and
 *   `laneSetOf` drops and dedupes *by design* (`lanes.ts:154`), so checking after normalisation
 *   would let a duplicate through as a pass;
 * - **at least `LANES_PER_SIDE_MIN` on each side**, via `LANE_SIDES` — a side with no open lane
 *   has no target on it at all, so there is nothing there to play. This is *opening* only: a lane
 *   change may close one later, and §4.3's constraint on that is `laneInvariantFindings`';
 * - **normalised through `laneSetOf`** (D7) — the order an author writes is free, and every later
 *   reader gets `LANE_ORDER` order, which the determinism claim depends on.
 */
function parseLanes(value: unknown): LaneSet {
  if (!Array.isArray(value)) {
    fail(
      `lanes is not an array (${JSON.stringify(value)}); ` +
        'a chart must state the lanes it opens with, one id per lane',
    );
  }

  const ids: LaneId[] = [];
  value.forEach((rawId, index) => {
    const where = `lanes[${index}]`;
    const id = requireLaneId(rawId, where, 'lane');
    if (ids.includes(id)) {
      fail(
        `${where} repeats lane ${JSON.stringify(id)}, which lanes[${ids.indexOf(id)}] already names — ` +
          'a lane set lists each lane once',
      );
    }
    ids.push(id);
  });

  if (!LANE_SET_SIZES.includes(ids.length)) {
    fail(
      `lanes has ${ids.length} ${ids.length === 1 ? 'entry' : 'entries'}; a lane set is ` +
        `${LANE_SET_SIZES[0]}–${LANE_SET_SIZES[LANE_SET_SIZES.length - 1]} lanes, one per entry`,
    );
  }

  for (const side of ['left', 'right'] as const) {
    const open = ids.filter(id => LANE_SIDES[id] === side);
    if (open.length < LANES_PER_SIDE_MIN) {
      fail(
        `lanes has no lane on the ${side} side; a chart opens with at least ` +
          `${LANES_PER_SIDE_MIN} lane on each side, or there is no target there to aim at`,
      );
    }
  }

  return laneSetOf(ids);
}

/* -------------------------------------------------------------------------- */
/* The header                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Reject a chart written for another schema version, naming what moved.
 *
 * The message is load-time user-facing text for an *author*, not a stack trace, so a v2 file is
 * told that the format moved and which three things it renamed. It is read from `parseChart`
 * **before** the unknown-key check: a real v2 file has a `rows` key, and reporting that first
 * would call a well-formed v2 chart malformed and bury the one sentence that says what to do.
 */
function requireSchemaVersion(source: Record<string, unknown>): void {
  const schemaVersion = requireInteger(source, 'schemaVersion', 'chart header');
  if (schemaVersion === CHART_SCHEMA_VERSION) return;

  fail(
    `schemaVersion is ${schemaVersion}; this validator reads ${CHART_SCHEMA_VERSION}. ` +
      'The format moved rather than the file being malformed: v3 replaces the `rows` timeline ' +
      'with `lanes`, the opening lane set; renames the `slide` note type to `laneChange`; and ' +
      'replaces a slide’s `slideDir` with the `toLane` the note arcs to. ' +
      'Re-author the chart as v3.',
  );
}

function parseHeader(value: Record<string, unknown>): ChartHeader {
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

  // Schema v3's opening lane set, normalised to `LANE_ORDER` order here so every later reader —
  // `song.ts`, the session, the validator — reads one canonical set.
  const lanes = parseLanes(value.lanes);

  const header: ChartHeader = {
    schemaVersion: CHART_SCHEMA_VERSION,
    songId: songId as SongId,
    difficulty: difficulty as DifficultyId,
    level,
    bpm,
    offsetMs,
    lanes,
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

  /*
   * `lane` is a real lane id on **every** note, `break` included — see the header's wart. It is
   * not checked against the header's opening set: a note on a lane a lane change closed is folded
   * onto the nearest open lane on its side, not refused (D6), and the fold is the behaviour.
   */
  const lane = requireLaneId(value.lane, where, 'lane', index);

  const note: ChartNote = { timeMs, lane, type: noteType };

  /*
   * `durationMs` and `toLane` are the two halves of v3's gesture pairs, and each is checked in
   * both directions — present on the type that means it, rejected on every other one. The "only"
   * half is the one that catches a copy-pasted hold record edited to a tap and not fully.
   *
   * `durationMs` belongs to a `hold` and to a `laneChange` (D1): a hold lasts, and an arc has a
   * length. A `laneChange`'s length must be positive for the hold's reason and one more — a
   * zero-length arc is a gesture with no length, so it would settle at its head and judge as a
   * release that never moved.
   */
  const hasDuration = noteType === 'hold' || noteType === 'laneChange';
  if (hasDuration) {
    const durationMs = requireFinite(value, 'durationMs', `${where} (a ${noteType})`, index);
    if (durationMs <= 0) {
      fail(
        `${where} is a ${noteType} with durationMs ${durationMs}; ` +
          `a ${noteType} lasts longer than 0 ms`,
        index,
      );
    }
    note.durationMs = durationMs;
  } else if (value.durationMs !== undefined) {
    fail(`${where} is a ${noteType} with a durationMs; only a hold or a laneChange has a duration`, index);
  }

  if (noteType === 'laneChange') {
    const toLane = requireLaneId(value.toLane, `${where} (a laneChange)`, 'toLane', index);
    if (toLane === lane) {
      fail(
        `${where} is a laneChange from ${JSON.stringify(lane)} to ${JSON.stringify(toLane)}; ` +
          'an arc moves the note to a different lane',
        index,
      );
    }
    note.toLane = toLane;
  } else if (value.toLane !== undefined) {
    fail(`${where} is a ${noteType} with a toLane; only a laneChange moves lanes`, index);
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
 * A gesture's *end* is checked too — `timeMs + durationMs`, which `parseChart` knows
 * without the offset. A hold that rings past the song, or a `laneChange` whose arc has not
 * arrived by the last frame, would otherwise be judged un-finishable: the body would outlive
 * the music. Both carry `durationMs`, so one rule covers both.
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
        `note ${index} is a ${note.type} ending at ${note.timeMs + note.durationMs} ms, ` +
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
 *
 * The **version is checked first**, before the unknown-key sweep: a v2 file carries `rows`, and
 * reporting that as a typo would call a well-formed v2 chart malformed instead of saying the
 * format moved. For a v3 file the key sweep still runs, so a v3 chart with `rows` is rejected as
 * the stale field it is.
 */
export function parseChart(value: unknown, timing: ChartTiming): Chart {
  if (!isRecord(value)) fail(`a chart is an object, not ${JSON.stringify(value)}`);

  requireSchemaVersion(value);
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
