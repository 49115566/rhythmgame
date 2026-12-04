/**
 * The asset vocabulary — phase 2, milestone 6.
 *
 * One module holds every name and shape that phase 3 and phase 4 need in order to
 * talk about phase 2's output, so that neither of them invents a second spelling.
 * There is no `require()` and no import of data here: this file is types and the
 * id tuples they are derived from, and it is safe to import from anywhere.
 *
 * # The ids are a mirror, and the mirror is the risk
 *
 * The generator has its own copy of these lists — `tools/artgen/palettes.mjs`
 * (`SONG_ORDER`, `DIFFICULTY_ORDER`, `NOTE_SKIN_ORDER`, `NOTE_TYPES`) and
 * `tools/synth` for the voices. That copy cannot be imported across the
 * Node/TS boundary — `tools/` is dependency-free ESM run by `node`, this is a
 * Metro module — so the two are kept in step by hand and by assertion:
 *
 *   - here, `Record<SongId, …>` in `registry.ts` makes a *missing* entry a
 *     `typecheck` failure, so a song added to the pipeline and forgotten here
 *     cannot bundle;
 *   - in `atlas.ts`, the frame map is walked from these tuples, so a skin or note
 *     type that exists in the JSON but not in this file (or the reverse) throws
 *     at module load rather than drawing nothing at run time.
 *
 * A generator-side addition that reaches neither is still possible; that is why
 * the counterpart is named in each comment. Phase 4's chart validator is the
 * natural place to cross-check chart ids against `SongId`.
 */

/* -------------------------------------------------------------------------- */
/* Songs, difficulties, sections                                              */
/* -------------------------------------------------------------------------- */

/**
 * The four songs, in `tools/artgen/palettes.mjs#SONG_ORDER` order — the same
 * order the manifest, the jackets and Song Select use.
 */
export const SONG_IDS = ['neon-skyline', 'bloom-theory', 'overclock', 'pixel-heart'] as const;

export type SongId = (typeof SONG_IDS)[number];

/**
 * The four difficulty tiers, mirroring `tools/artgen/palettes.mjs#DIFFICULTY_ORDER`
 * and the wireframe key (`Easy purple, Normal teal/blue, Hard orange/brown,
 * Expert red/pink`).
 *
 * This is the *tier*, not the level label. A `13+` in the wireframe's medallion is
 * a level number with a suffix, which belongs to phase 4's chart schema; adding it
 * here would make "difficulty" mean two different things.
 */
export const DIFFICULTY_IDS = ['easy', 'normal', 'hard', 'expert'] as const;

export type DifficultyId = (typeof DIFFICULTY_IDS)[number];

/**
 * The section labels the synth emits — every song's `schema.sectionOrder` is some
 * ordering of these five, and the menu loop declares only `A` and `B`.
 *
 * Exported as a tuple so a caller can narrow (`SECTION_NAMES.includes(name)`) or
 * compare (`name === 'BREAK'`) against one list. It is deliberately **not** the
 * declared type of the JSON fields below: a `import … from '*.json'` widens string
 * literals to `string`, so typing `sections[].name` as this union would only be
 * satisfiable by casting the whole file — and a cast is exactly what the atlas
 * module refuses to do. The honest options were a load-time scan of all ~4,000
 * event section labels or a `string` field; this takes the `string` field and names
 * the closed set beside it.
 */
export const SECTION_NAMES = ['INTRO', 'A', 'B', 'BREAK', 'OUTRO'] as const;

export type SectionName = (typeof SECTION_NAMES)[number];

/* -------------------------------------------------------------------------- */
/* Note skins                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Mirrors `tools/artgen/palettes.mjs#NOTE_SKIN_ORDER`: the four shipped skins, in the atlas's
 * row order.
 *
 * The order is not cosmetic. `atlas.ts` validates the committed map by walking this tuple and
 * pairing entry *n* with cell row *n*, so a swapped pair here does not typecheck-fail — it fails
 * at app start as a frame overflowing its cell, which names the note type and not the reorder.
 * Keep this list and `NOTE_SKIN_ORDER` byte-identical.
 *
 * `default` is the one `unlocked: true` entry, and `playfield.test.ts` requires exactly one
 * unlocked skin to be the one gameplay draws. `pastel` and `tropical` are the two the Shop sells;
 * buying one flips its flag in the store, not here.
 */
export const SKIN_IDS = ['default', 'primary', 'pastel', 'tropical'] as const;

export type SkinId = (typeof SKIN_IDS)[number];

/**
 * Mirrors `tools/artgen/palettes.mjs#NOTE_TYPES`; also the atlas's five columns.
 *
 * The third entry is **`laneChange`** as of schema v3: the note that moves from one lane to
 * another, authored as a `toLane`. It keeps the third position so the atlas column does not move —
 * the *drawing* there is phase 4's arc head marker, and the frame map's own key for that column is
 * `laneChange` on all four skins, in this order. `vocabulary.test.ts` asserts that equality against
 * the committed map, so the pair cannot drift.
 */
export const NOTE_TYPES = ['tap', 'flick', 'laneChange', 'hold', 'break'] as const;

export type NoteType = (typeof NOTE_TYPES)[number];

/* -------------------------------------------------------------------------- */
/* SFX, washes, icons, textures                                               */
/* -------------------------------------------------------------------------- */

/**
 * The nine SFX, named by their literal basenames so that the map in
 * `registry.ts` is provably one-to-one with `assets/audio/sfx/*.m4a`.
 *
 * `tap-1..5` are **the five note voices**, one per note type: the pitch a player hears is
 * a function of *what they hit* (`audio/noteVoice.ts` owns the mapping, and it is stated
 * there rather than inferred from the order here). They are separate files because they
 * are separate sounds, and separate ids here because that is what a `require()` needs.
 *
 * `tap-1..3` used to be "the same tap sound with different lane pans" and were played by
 * rotation over the note index. That is gone: the per-lane pan is unimplemented in the
 * runtime, and the note type now selects the voice. `tap-4` (hold) and `tap-5` (break)
 * are the two voices that change added.
 *
 * The `tap-` prefix is historical and now slightly odd — a `break` note plays `tap-5` —
 * but the ids are asset filenames, and renaming five committed files to make the prefix
 * read better would churn the manifest, the review packet and this tuple for no
 * behavioural gain. `noteVoice.ts`'s table is where the honest naming lives.
 */
export const SFX_NAMES = [
  'tap-1',
  'tap-2',
  'tap-3',
  'tap-4',
  'tap-5',
  'break-charge',
  'ui-tick',
  'purchase-chime',
  'stamp-hit',
] as const;

export type SfxName = (typeof SFX_NAMES)[number];

/** The three menu washes (`tools/artgen/washes.mjs`), one per menu family. */
export const WASH_NAMES = ['stage', 'cards', 'results'] as const;

export type WashName = (typeof WASH_NAMES)[number];

/** The icon set (`tools/artgen/icons.mjs`): coin, item, three badges, three stamps. */
export const ICON_NAMES = [
  'coin',
  'item',
  'badge-bronze',
  'badge-gold',
  'badge-silver',
  'stamp-clear',
  'stamp-full-combo',
  'stamp-all-perfect',
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/**
 * The UI textures (`tools/artgen/icons.mjs`, `art/texture/*` in the manifest):
 * card grain, the neon streak, and the divider highlight. They are not icons —
 * nothing labels them — so they get their own record rather than widening
 * `ICONS`.
 */
export const TEXTURE_NAMES = ['grain', 'streak', 'divider'] as const;

export type TextureName = (typeof TEXTURE_NAMES)[number];

/* -------------------------------------------------------------------------- */
/* The asset module handle                                                    */
/* -------------------------------------------------------------------------- */

/**
 * What `require()` of an asset file yields in React Native: an opaque number the
 * asset registry maps to a file inside the bundle. `Image` takes it directly and so
 * does `expo-audio`'s `createAudioPlayer`.
 *
 * Deliberately *not* `expo-asset`'s `Asset` object. Nothing in this milestone loads,
 * downloads, measures or renders anything — those are load-time decisions for
 * phase 3 — and `expo-asset`'s `Asset.fromModule` turns this number into a URI at
 * the moment it is called, which is precisely the decision this layer must not make
 * on phase 3's behalf.
 */
export type AssetModule = number;

/* -------------------------------------------------------------------------- */
/* The note-skin atlas                                                        */
/* -------------------------------------------------------------------------- */

/** Where a frame's anchor sits: the ink box's centre, or a hold's head cap. */
export type AnchorOrigin = 'frame-centre' | 'cap-head';

/** Which axis a hold body stretches along; `x` for the horizontal capsule. */
export type StretchAxis = 'x' | 'y';

/**
 * A hold's 9-slice insets, in source pixels of the frame. A hold body must stretch
 * to its duration, so its cap art cannot be one rect: the middle band repeats and
 * these are the fixed ends.
 */
export type NineSlice = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  stretchAxis: StretchAxis;
};

/**
 * One note's rect in the sheet.
 *
 * `x`/`y`/`w`/`h` bound the *ink*, not the 256 px cell — a cell is mostly
 * transparent padding, and an anchor expressed against the padding would mean
 * "tap the centre of the nothing". `anchorX`/`anchorY` are therefore relative to
 * the frame's top-left (`anchorUnits: "frame"` in the map).
 */
export type AtlasFrame = {
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
  anchorOrigin: AnchorOrigin;
  /** Present on `hold` and only on `hold`; `atlas.ts` asserts that both ways. */
  nineSlice?: NineSlice;
  /** Hold only: spare pixels of the stretch band beyond the 9-slice, if any. */
  stretchBandSpread?: number;
};

export type AtlasSkin = {
  title: string;
  unlocked: boolean;
  frames: Record<NoteType, AtlasFrame>;
};

/**
 * `note-skins.json` — the frame map the atlas generator measures from the PNG.
 *
 * `image` is the path the generator recorded (relative to `lyra/assets/`); the
 * actual bundle handle for that PNG lives in `registry.ts`, because only a
 * literal `require()` can produce one.
 */
export type AtlasMap = {
  schemaVersion: number;
  image: string;
  width: number;
  height: number;
  cellSize: number;
  columns: number;
  rows: number;
  /** How `anchorX`/`anchorY` are measured: against the frame, not the cell. */
  anchorUnits: 'frame';
  skins: Record<SkinId, AtlasSkin>;
};

/* -------------------------------------------------------------------------- */
/* Song timing data                                                           */
/* -------------------------------------------------------------------------- */

/**
 * These describe the *generator's* output (`tools/synth`, `tools/lib/manifest.mjs`
 * conventions) and nothing else — they are a reading aid for the committed JSON,
 * not an input format.
 *
 * `schemaVersion` is the guard: it is `1` in every file today, and `atlas.ts`
 * asserts its own copy. Phase 4 asserts the events' copy when it reads them.
 *
 * Fields are the ones phases 3–4 are known to read. The `master` (limiter
 * telemetry), `voices` (per-voice counts) and `notes` (prose) blocks are
 * deliberately absent: a type that claims to describe fields nobody reads is a
 * maintenance debt with no consumer, and the JSON is the record of them.
 */
export type SongSchema = {
  bpm: number;
  sampleRate: number;
  beatsPerBar: number;
  totalBars: number;
  samplesPerBeat: number;
  samplesPerBar: number;
  /** False only for tempos where `44100 × 60 / bpm` is not an integer (174 BPM). */
  samplesPerBeatIsInteger: boolean;
  /** The authoritative length: integer frames, and what charts align to. */
  lengthSamples: number;
  lengthMs: number;
  /** Values are drawn from `SECTION_NAMES`; `string` here for the reason given above. */
  sectionOrder: string[];
};

export type SongSection = {
  index: number;
  /** One of `SECTION_NAMES` — see the note on that tuple. */
  name: string;
  bars: number;
  startBar: number;
  endBar: number;
  startSample: number;
  endSample: number;
  startMs: number;
  endMs: number;
};

/** The BREAK section's bounds, duplicated at the top level for phase 3's drop-in. */
export type BreakSection = {
  startSample: number;
  endSample: number;
  startMs: number;
  endMs: number;
};

/** Loop points, present on the menu BGM and `null` on every song. */
export type LoopRegion = {
  startSample: number;
  endSample: number;
  lengthSamples: number;
  /** Crossfade samples at the loop seam. */
  foldSamples: number;
  lengthMs: number;
};

/** `meta.json`: what phase 3 reads for duration, sections and the break window. */
export type SongMeta = {
  schemaVersion: number;
  /** The generator's own id, e.g. `song/neon-skyline` or `bgm/menu-loop`. */
  song: string;
  title: string;
  artist: string;
  genre: string;
  schema: SongSchema;
  sections: SongSection[];
  breakSection: BreakSection | null;
  loop: LoopRegion | null;
};

/**
 * One onset in the rendered buffer. `sample` is a frame index in the buffer the
 * audio was mixed at, so `timeMs = round(sample / 44.1)` is exact by construction.
 *
 * `voice` stays a `string`: the synth's voice list (`tools/synth/voices.mjs#VOICES`)
 * is an audio-authoring concern and phase 4 reads these in Node, where a loose name
 * is honest. `section` is the closed set the timing data uses, so a new section
 * label in the synth fails this module's import rather than typing a stale union.
 */
export type SongEvent = {
  index: number;
  voice: string;
  sample: number;
  bar: number;
  beatInBar: number;
  /** One of `SECTION_NAMES` — see the note on that tuple. */
  section: string;
  durationSamples: number;
  gain: number;
  pan: number;
};

/**
 * `events.json`: every onset with its sample index. Phase 4's chart validator and
 * the onset checks read this; phase 3 reads `meta` instead, because it does not
 * need 941 events to know how long a song is.
 */
export type SongEvents = {
  schemaVersion: number;
  song: string;
  bpm: number;
  sampleRate: number;
  beatsPerBar: number;
  lengthSamples: number;
  lengthMs: number;
  eventCount: number;
  countByVoice: Record<string, number>;
  sections: SongSection[];
  events: SongEvent[];
};
