/**
 * The note-skin atlas — phase 2, milestone 6.
 *
 * `note-skins.json` is generated and measured by `tools/artgen/atlas.mjs` in
 * milestone 5: the frame map is read back out of the delivered PNG, not predicted
 * from the drawing code. This module is the consumer side of that contract. It
 * imports the committed map, narrows it through a validator, and exposes a typed
 * frame lookup — so phase 3 can write `frameFor('default', 'hold')` and never touch
 * a raw JSON value.
 *
 * # Why the validation throws at module load
 *
 * The map is generated and already asserted by the generator, so an inconsistency
 * here means one thing: the committed JSON has drifted from the code that names it
 * (a skin renamed, a note type added, a hand-edit). That is exactly the class of
 * mistake that should never reach phase 3, where a wrong rect is a gameplay bug.
 *
 * So the check runs when this module is first imported — at app start, not on one
 * screen — and a failure is a red box that names the offending pair rather than a
 * note that draws nothing. Deliberate. Nothing renders here.
 *
 * # Why the pairs are walked from `types.ts`, not from the JSON's own keys
 *
 * `Object.keys(map.skins)` would validate whatever the file happens to contain, so a
 * frame map missing an entire skin would iterate zero times and pass. Walking
 * `SKIN_IDS` × `NOTE_TYPES` makes "a note type exists in code but has no frame" a
 * loud failure, which is the direction that matters. The reverse — a skin in the JSON
 * that code does not know about — is caught separately by comparing the key count.
 */

import rawAtlasJson from '../../assets/img/atlas/note-skins.json';

import {
  NOTE_TYPES,
  SKIN_IDS,
  type AnchorOrigin,
  type AtlasFrame,
  type AtlasMap,
  type AtlasSkin,
  type NineSlice,
  type NoteType,
  type SkinId,
} from './types';

/**
 * The map schema this validator understands. Bumped only in lockstep with
 * `tools/artgen/atlas.mjs`; a mismatch fails here rather than being tolerated,
 * because the fields a validator does not know about are the ones it cannot check.
 */
const ATLAS_SCHEMA_VERSION = 1;

/** `anchorOrigin` is a closed set, and both values are in use (hold is `cap-head`). */
const ANCHOR_ORIGINS: readonly AnchorOrigin[] = ['frame-centre', 'cap-head'];

/** Fail with one consistent prefix so a red box is identifiable at a glance. */
function fail(message: string): never {
  throw new Error(`atlas: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Frame rects are source pixels: integers, so a fractional rect is a generator bug. */
function requireInteger(source: Record<string, unknown>, key: string, where: string): number {
  const value = source[key];
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    fail(`frame ${where} has a non-integer ${key} (${JSON.stringify(value)})`);
  }
  return value;
}

function requireYesNo(source: Record<string, unknown>, key: string, where: string): boolean {
  const value = source[key];
  if (typeof value !== 'boolean') {
    fail(`${where} has a non-boolean ${key} (${JSON.stringify(value)})`);
  }
  return value;
}

function requireTitle(source: Record<string, unknown>, where: string): string {
  const value = source.title;
  if (typeof value !== 'string' || value.length === 0) {
    fail(`${where} has no title`);
  }
  return value;
}

/**
 * Validate one frame against the sheet *and* against its own cell.
 *
 * Both bounds are checked on purpose. The sheet check is the one that matters for
 * drawing — a rect outside the PNG samples nothing. The cell check is the stricter
 * reading and is what keeps the grid honest: the generator lays notes out one per
 * 256 px cell, so a silhouette that overflowed into a neighbour would still be "in
 * bounds" on the sheet while being a mixed-up sprite in play.
 *
 * Note that a frame is the *ink* box, not the cell (a tap is 186 px inside a 256 px
 * cell), so neither check may assume the frame is the whole cell.
 */
function parseFrame(
  value: unknown,
  skinId: SkinId,
  noteType: NoteType,
  cell: { x: number; y: number },
  sheet: { width: number; height: number },
  cellSize: number,
): AtlasFrame {
  const where = `(${skinId}, ${noteType})`;
  if (!isRecord(value)) fail(`no frame for ${where}`);

  const x = requireInteger(value, 'x', where);
  const y = requireInteger(value, 'y', where);
  const w = requireInteger(value, 'w', where);
  const h = requireInteger(value, 'h', where);

  if (w <= 0 || h <= 0) fail(`frame ${where} is empty (${w}×${h})`);
  if (x < 0 || y < 0 || x + w > sheet.width || y + h > sheet.height) {
    fail(
      `frame ${where} at ${x},${y} ${w}×${h} is outside the ${sheet.width}×${sheet.height} sheet`,
    );
  }
  if (x < cell.x || y < cell.y || x + w > cell.x + cellSize || y + h > cell.y + cellSize) {
    fail(
      `frame ${where} at ${x},${y} ${w}×${h} overflows its ${cellSize} px cell at ${cell.x},${cell.y} — ` +
        'the atlas is a grid, so a note may not spill into its neighbour',
    );
  }

  const anchorX = requireInteger(value, 'anchorX', where);
  const anchorY = requireInteger(value, 'anchorY', where);
  if (anchorX < 0 || anchorX > w || anchorY < 0 || anchorY > h) {
    fail(`frame ${where} anchors at ${anchorX},${anchorY}, outside its own ${w}×${h} frame`);
  }

  const anchorOrigin = value.anchorOrigin;
  if (typeof anchorOrigin !== 'string' || !ANCHOR_ORIGINS.includes(anchorOrigin as AnchorOrigin)) {
    fail(`frame ${where} has anchorOrigin ${JSON.stringify(anchorOrigin)}; expected frame-centre or cap-head`);
  }

  return {
    x,
    y,
    w,
    h,
    anchorX,
    anchorY,
    anchorOrigin: anchorOrigin as AnchorOrigin,
    nineSlice: parseNineSlice(value, where, noteType, w, h),
    stretchBandSpread: optionalSpread(value, where),
  };
}

/**
 * The 9-slice insets, which a hold must have and nothing else may have.
 *
 * A hold body stretches to its duration, so its caps cannot be one rect. Any other
 * note type carrying insets means the generator and this type disagree about what
 * the field is for, so it is an error rather than ignored.
 */
function parseNineSlice(
  frame: Record<string, unknown>,
  where: string,
  noteType: NoteType,
  w: number,
  h: number,
): NineSlice | undefined {
  const raw = frame.nineSlice;

  if (noteType !== 'hold') {
    if (raw !== undefined) fail(`frame ${where} has nineSlice insets, but only hold stretches`);
    return undefined;
  }

  if (!isRecord(raw)) fail(`frame ${where} is a hold but has no nineSlice insets`);

  const left = requireInteger(raw, 'left', `${where} nineSlice`);
  const right = requireInteger(raw, 'right', `${where} nineSlice`);
  const top = requireInteger(raw, 'top', `${where} nineSlice`);
  const bottom = requireInteger(raw, 'bottom', `${where} nineSlice`);

  if (left < 0 || right < 0 || top < 0 || bottom < 0) {
    fail(`frame ${where} has negative nineSlice insets`);
  }
  // The fixed ends must leave a stretchable band, on the axis the body grows along.
  if (left + right >= w) {
    fail(`frame ${where} nineSlice ends (${left} + ${right}) leave no stretch band in ${w} px`);
  }
  if (top + bottom > h) {
    fail(`frame ${where} nineSlice insets (${top} + ${bottom}) exceed its ${h} px height`);
  }

  const stretchAxis = raw.stretchAxis;
  if (stretchAxis !== 'x' && stretchAxis !== 'y') {
    fail(`frame ${where} nineSlice stretchAxis is ${JSON.stringify(stretchAxis)}; expected x or y`);
  }

  return { left, right, top, bottom, stretchAxis };
}

function optionalSpread(frame: Record<string, unknown>, where: string): number | undefined {
  const raw = frame.stretchBandSpread;
  if (raw === undefined) return undefined;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    fail(`frame ${where} has a bad stretchBandSpread (${JSON.stringify(raw)})`);
  }
  return raw;
}

function parseSkin(
  value: unknown,
  skinId: SkinId,
  row: number,
  sheet: { width: number; height: number },
  cellSize: number,
): AtlasSkin {
  if (!isRecord(value)) fail(`no skin for ${skinId}`);

  const title = requireTitle(value, `skin ${skinId}`);
  const unlocked = requireYesNo(value, 'unlocked', `skin ${skinId}`);

  const rawFrames = value.frames;
  if (!isRecord(rawFrames)) fail(`skin ${skinId} has no frames`);

  // Walk the code's note types, not the JSON's keys — see the header.
  const frames: Record<NoteType, AtlasFrame> = {} as Record<NoteType, AtlasFrame>;
  NOTE_TYPES.forEach((noteType, column) => {
    frames[noteType] = parseFrame(
      rawFrames[noteType],
      skinId,
      noteType,
      { x: column * cellSize, y: row * cellSize },
      sheet,
      cellSize,
    );
  });

  const extra = Object.keys(rawFrames).filter(key => !(NOTE_TYPES as readonly string[]).includes(key));
  if (extra.length > 0) {
    fail(`skin ${skinId} has frames for unknown note types: ${extra.join(', ')}`);
  }

  return { title, unlocked, frames };
}

/**
 * Narrow the committed JSON to `AtlasMap`, or throw.
 *
 * Exported because it is the whole check, and because a future milestone may want to
 * run it against a file other than the committed one (a generator's preview output) —
 * but `ATLAS_MAP` below is the only value anything should import.
 */
export function parseAtlasMap(value: unknown): AtlasMap {
  if (!isRecord(value)) fail('note-skins.json is not an object');

  if (value.schemaVersion !== ATLAS_SCHEMA_VERSION) {
    fail(
      `schemaVersion is ${JSON.stringify(value.schemaVersion)}; expected ${ATLAS_SCHEMA_VERSION}. ` +
        'The map format changed and this validator has not — fix them together.',
    );
  }

  if (typeof value.image !== 'string' || value.image.length === 0) {
    fail('no image path in the map');
  }

  const width = requireInteger(value, 'width', 'sheet');
  const height = requireInteger(value, 'height', 'sheet');
  const cellSize = requireInteger(value, 'cellSize', 'sheet');
  const columns = requireInteger(value, 'columns', 'sheet');
  const rows = requireInteger(value, 'rows', 'sheet');

  if (cellSize <= 0) fail(`cellSize is ${cellSize}`);
  // The sheet must be exactly the cell grid, or every cell-relative bound below is a lie.
  if (width !== cellSize * columns) {
    fail(`width ${width} is not cellSize ${cellSize} × columns ${columns} = ${cellSize * columns}`);
  }
  if (height !== cellSize * rows) {
    fail(`height ${height} is not cellSize ${cellSize} × rows ${rows} = ${cellSize * rows}`);
  }
  if (columns !== NOTE_TYPES.length) {
    fail(`columns is ${columns}; there are ${NOTE_TYPES.length} note types`);
  }
  if (rows !== SKIN_IDS.length) {
    fail(`rows is ${rows}; there are ${SKIN_IDS.length} skins`);
  }
  // Anchors are relative to the frame, so nothing but "frame" is interpretable here.
  if (value.anchorUnits !== 'frame') {
    fail(`anchorUnits is ${JSON.stringify(value.anchorUnits)}; expected "frame"`);
  }

  const rawSkins = value.skins;
  if (!isRecord(rawSkins)) fail('no skins in the map');

  const skins: Record<SkinId, AtlasSkin> = {} as Record<SkinId, AtlasSkin>;
  SKIN_IDS.forEach((skinId, row) => {
    skins[skinId] = parseSkin(rawSkins[skinId], skinId, row, { width, height }, cellSize);
  });

  const extraSkins = Object.keys(rawSkins).filter(key => !(SKIN_IDS as readonly string[]).includes(key));
  if (extraSkins.length > 0) {
    fail(`the map has skins no code names: ${extraSkins.join(', ')}`);
  }

  return {
    schemaVersion: ATLAS_SCHEMA_VERSION,
    image: value.image,
    width,
    height,
    cellSize,
    columns,
    rows,
    anchorUnits: 'frame',
    skins,
  };
}

/** Freeze the structure, not just its top level: later phases import it read-only anyway. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

/**
 * The validated frame map. Validated once, at import, deliberately — see the header.
 */
export const ATLAS_MAP: AtlasMap = deepFreeze(parseAtlasMap(rawAtlasJson as unknown));

/** The sheet's pixel dimensions; phase 3 scales from these. */
export const ATLAS_SIZE: { width: number; height: number } = Object.freeze({
  width: ATLAS_MAP.width,
  height: ATLAS_MAP.height,
});

/**
 * 2 skins × 5 note types. Exported because it is the number a bundle check can assert
 * (`app/spike/index.tsx` prints it) and a reviewer can read off the map.
 */
export const ATLAS_FRAME_COUNT: number = SKIN_IDS.length * NOTE_TYPES.length;

/**
 * The typed lookup phase 3 draws from. Total over the validated pairs by
 * construction: every `(skin, noteType)` in the tuples was resolved during
 * validation, so this cannot miss.
 */
export function frameFor(skin: SkinId, noteType: NoteType): AtlasFrame {
  return ATLAS_MAP.skins[skin].frames[noteType];
}
