/**
 * Which sound each note type makes — phase 9's feedback policy, corrected.
 *
 * # What was wrong, and what this file replaces
 *
 * `app/game.tsx` used to pick a tap sound by **rotation**: `noteIndex % 3` over the three
 * committed tap files. Every claimed note made a sound, and the pitch a player heard was a
 * function of *how far into the chart the note was* — a number the player cannot see,
 * cannot influence and cannot learn. Two taps of the same kind could sound like different
 * notes; two different kinds could sound the same.
 *
 * The type was already at the call site. `JudgedTiming` (`game/session.ts`) carries
 * `noteIndex`, `type`, `judgement` and `deltaMs`, set by the same statement that sets
 * `lastJudgedIndex`, so nothing in the reducer had to change: this is a mapping table plus
 * a play site. What it buys is the thing a feedback sound is *for* — a low thud now means a
 * break and a bright ring means a hold, in every run, on every song.
 *
 * # Why this is a separate module rather than a record in the route
 *
 * The same reason `sfx.ts` is one: `registry.ts` `require()`s every `.m4a`, and a
 * `require()` of an audio file throws a `SyntaxError` under `tsx --test`. So the *policy*
 * lives here with a type-only import and no device, no React and no store, and the
 * *asset* is resolved by whoever can `require()` — `app/game.tsx` through
 * `NOTE_VOICES`. That split is what lets `noteVoice.test.ts` prove the mapping is total by
 * importing this file, which is a stronger claim than reading the route as text.
 *
 * # Why the table is `Record<NoteType, …>`
 *
 * `NOTE_TYPES` has five members and the tuple is closed. A sixth note type added there and
 * forgotten here is a `typecheck` failure rather than a type that silently gets no sound —
 * the same idiom `registry.ts` uses for `Record<SongId, …>`. The runtime half is that the
 * table is walked against the live tuple in `noteVoice.test.ts`, because a cast or a
 * JSON-fed value could typecheck and still be wrong.
 *
 * # What this file deliberately does not decide
 *
 * - **The gain, the players and the gating.** `settings.tapSounds` decides whether any of
 *   this plays and `sfxVolume` decides how loud; both are read once per run in the route
 *   (decision 6, frozen at mount). A policy module that read a setting would be a second
 *   reader of a value the route owns.
 * - **Whether a note sounds at all.** This maps a *type* to a voice. The route decides
 *   that only an input-claimed note sounds, which is what `lastJudgedTiming === undefined`
 *   after an auto-miss already expresses.
 * - **The pitch, the length, the pan.** Those are the `.m4a` files' own properties, authored
 *   in `tools/synth/sfx.mjs` and measured into the manifest (centroids 4564 / 2867 / 1705 /
 *   1169 / 823 Hz for hold / flick / tap / laneChange / break). Restating a frequency here
 *   would be a number that could disagree with the file.
 */

import type { NoteType, SfxName } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* The mapping                                                                */
/* -------------------------------------------------------------------------- */

/**
 * The five voices, one per note type, and the reason the change was worth making.
 *
 * Each row is a decision about *character*, not just pitch, because a player hears a
 * gesture rather than a frequency:
 *
 * - **`tap` → `tap-1`** (1705 Hz, 64 ms): the baseline. It is the most common note in every
 *   chart, so it is the middle of the set in pitch, length and brightness — everything else
 *   reads as a deviation from it.
 * - **`flick` → `tap-2`** (2867 Hz, 68 ms): high, short and bright, which is what the
 *   gesture looks like. It also matches the `flickTick` haptic's character, so the two
 *   feedback channels agree about the same note.
 * - **`laneChange` → `tap-3`** (1169 Hz, 72 ms): low-mid with almost no noise. A lane
 *   change is a *move* rather than an impact — the note is placed, not struck — so it is
 *   the least percussive voice of the five and the one closest to the tap it usually
 *   follows.
 * - **`hold` → `tap-4`** (4564 Hz, 96 ms): the highest and longest. A hold is the one
 *   gesture with duration, so its sound is the one that rings; at 200 ms note spacing a
 *   long high tail is what separates "I held it" from "I tapped it".
 * - **`break` → `tap-5`** (823 Hz, 88 ms): the lowest and heaviest. A break already has
 *   `break-charge` swelling under it for ~600 ms, so this is the impact at the *end* of
 *   that swell — low, dark, short — rather than a second rise.
 *
 * The values are `SfxName`s rather than `AssetModule`s on purpose: this file must be
 * importable from Node, and a `require()` of a `.m4a` is exactly what it cannot contain.
 * `registry.ts#NOTE_VOICES` turns each name into the bundle handle.
 */
export const NOTE_VOICE_FOR: Readonly<Record<NoteType, SfxName>> = Object.freeze({
  tap: 'tap-1',
  flick: 'tap-2',
  laneChange: 'tap-3',
  hold: 'tap-4',
  break: 'tap-5',
});

/**
 * The voice for one note type.
 *
 * Takes the **type and nothing else**. That is the whole correction: the old call site
 * passed `noteIndex`, so a rotation was expressible; this signature makes rotation
 * unrepresentable rather than merely unused, and `noteVoice.test.ts` calls it twice with
 * different indices' worth of context to pin that two notes of one type can only agree.
 *
 * No default and no fallback. A type that is not a key cannot reach here — `NoteType` is a
 * closed union and the record is total — so the only way to get `undefined` would be a cast,
 * and a cast is the caller's bug to see at the call site rather than a sound to invent.
 */
export function noteVoiceFor(type: NoteType): SfxName {
  return NOTE_VOICE_FOR[type];
}

/**
 * The note types that make a sound, in the order the table declares them.
 *
 * `Object.keys` on a frozen record would do, but a typed tuple read off `NOTE_TYPES` is
 * what the test compares against; this exists so a caller that needs to iterate voices
 * (the route creating one player per voice, today) does not build the list from string keys
 * Metro could not resolve.
 */
export const NOTE_VOICE_TYPES: readonly NoteType[] = Object.freeze([
  'tap',
  'flick',
  'laneChange',
  'hold',
  'break',
]);
