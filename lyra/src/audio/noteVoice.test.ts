/**
 * The note-voice policy's gate — the change that made a hit's *type* pick its pitch.
 *
 * `noteVoice.ts` is Node-loadable by construction (a type-only import, no registry, no React, no
 * `expo-audio`), so this file can do the thing a source scan cannot: **import the table and walk
 * it against the live unions.** That matters here more than usual, because the whole failure this
 * change removes was a *runtime* lookup — `noteIndex % players.length` — that typechecked, bundled
 * and sounded fine while telling the player nothing.
 *
 * # What is asserted, and why each one is worth a test
 *
 * 1. **The mapping is total over the live `NOTE_TYPES`.** The `Record<NoteType, SfxName>` type
 *    already refuses a missing key, so this is the runtime half: a cast, a widened index signature
 *    or a JSON-fed value would typecheck and still leave a type silent. Walking the live tuple is
 *    what makes "every note type sounds" a check rather than a claim.
 * 2. **No two types share a voice.** The point of the change is *distinct* feedback. Two types on
 *    one file would be a chart where a break and a tap sound identical — precisely the bug, one
 *    layer up. This is also what makes the five files a set rather than a pool.
 * 3. **Every voice is a real `.m4a` in the bundle.** Each value is checked against the live
 *    `SFX_NAMES` tuple *and* its `require()` line is found in `registry.ts` **read as text** — the
 *    scan `sfx.test.ts` established, and needed for the same reason (`registry.ts` `require()`s an
 *    `.m4a` at import time, which throws under `tsx --test`). A value that is a legal `SfxName` but
 *    absent from the registry would bundle as `undefined`, silence a whole note type, and pass every
 *    other test in this repository.
 * 4. **The generator and the app agree about which voice is which type.** The two tables cannot be
 *    imported together — `tools/` is dependency-free ESM run by `node`, this is a Metro module — so
 *    the generator records `meta.noteType` in `assets/manifest.json` and this file reads it back.
 *    That is the mirror `types.ts`'s header warns about, asserted instead of trusted.
 * 5. **The five voices are audibly distinct.** Read from the manifest's own measured
 *    `centroidHz`, with the same 25% floor `tools/build-assets.mjs` gates the build on. The build
 *    is the primary gate; this is the app-side copy, so a re-rendered asset that converged on
 *    another voice fails here too rather than only in a build nobody ran.
 * 6. **The route cannot rotate again.** `app/game.tsx` cannot be imported (it imports Skia, the
 *    registry and `expo-router`), so it is read as text — and the two facts pinned are that the play
 *    site looks the voice up by **type** and that no `noteIndex`-based index survives in it.
 *
 * # The guard on the guard
 *
 * Every source is asserted **substantial** before anything is claimed about it, and the manifest is
 * asserted to *contain* the five sfx rows before its numbers are read. A regex broken by a reformat
 * otherwise passes vacuously over an empty match — the failure mode this directory's scans are most
 * prone to.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { NOTE_TYPES, SFX_NAMES, type NoteType } from '@/assets/types';
import { NOTE_VOICE_FOR, NOTE_VOICE_TYPES, noteVoiceFor } from '@/audio/noteVoice';

/* -------------------------------------------------------------------------- */
/* Reading the committed files                                                */
/* -------------------------------------------------------------------------- */

/** A committed file's text, resolved from this module's own URL rather than the process cwd. */
function readText(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

/**
 * A source file with its comments removed.
 *
 * Load-bearing for `app/game.tsx`: its header *explains* the old `noteIndex %` rotation and the
 * effect comments quote the line that was removed, so a raw-text scan would find the strings it
 * asserts the absence of in the prose around them.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const REGISTRY_SOURCE = stripComments(readText('../assets/registry.ts'));
const NOTE_VOICE_SOURCE = stripComments(readText('./noteVoice.ts'));
const GAME_SOURCE = stripComments(readText('../../app/game.tsx'));

/** `lyra/assets/manifest.json` — the generator's own record of what it produced. */
const MANIFEST = JSON.parse(readText('../../assets/manifest.json')) as {
  steps: { id: string; outputs: { path: string; meta: Record<string, unknown> }[] }[];
};

/** Every `sfx/tap-N` step's output, by step id. */
const TAP_OUTPUTS = new Map(
  MANIFEST.steps
    .filter(step => step.id.startsWith('sfx/tap-'))
    .map(step => [step.id, step.outputs[0]] as const),
);

/** The manifest's `meta.noteType` for one voice, or `undefined` if the file predates the field. */
function manifestNoteType(sfx: string): unknown {
  return TAP_OUTPUTS.get(`sfx/${sfx}`)?.meta.noteType;
}

/** The manifest's measured spectral centroid for one voice, in Hz. */
function manifestCentroid(sfx: string): number {
  const value = TAP_OUTPUTS.get(`sfx/${sfx}`)?.meta.centroidHz;
  assert.equal(typeof value, 'number', `${sfx} has no measured centroidHz in the manifest`);
  return value as number;
}

/** The 25% floor `tools/build-assets.mjs#MIN_TAP_CENTROID_SEPARATION` gates the build on. */
const MIN_CENTROID_SEPARATION = 0.25;

/* -------------------------------------------------------------------------- */
/* 0. The guard on the guard                                                  */
/* -------------------------------------------------------------------------- */

describe('the scanned sources and the manifest are substantial', () => {
  test('both files strip to real code and the manifest carries all five voices', () => {
    // Floors well under each file's real length: this asserts the stripper and the paths are right,
    // not that a file may never shrink. `noteVoice.ts`'s floor is the lowest of the three because its
    // *code* is one frozen record, one accessor and one tuple — about 470 chars — and the rest of the
    // file is the reasoning, which the stripper removes by design. `sfx.test.ts` sets its own floor
    // low for the same reason.
    assert.ok(NOTE_VOICE_SOURCE.length > 400, `noteVoice.ts stripped to ${NOTE_VOICE_SOURCE.length} chars`);
    assert.ok(GAME_SOURCE.length > 20000, `app/game.tsx stripped to ${GAME_SOURCE.length} chars`);
    assert.ok(REGISTRY_SOURCE.length > 4000, `registry.ts stripped to ${REGISTRY_SOURCE.length} chars`);
    // The five voices, by step id. A missing one here means the manifest predates tap-4/tap-5 and
    // every cross-check below would pass over an absent row rather than a wrong one.
    assert.equal(TAP_OUTPUTS.size, 5, `the manifest lists ${TAP_OUTPUTS.size} sfx/tap-N step(s), expected 5`);
  });
});

/* -------------------------------------------------------------------------- */
/* 1. The table is total, and every entry is a real asset                       */
/* -------------------------------------------------------------------------- */

describe('NOTE_VOICE_FOR covers every note type with a registered voice', () => {
  test('every live note type has a voice', () => {
    for (const type of NOTE_TYPES) {
      const voice = NOTE_VOICE_FOR[type];
      assert.equal(typeof voice, 'string', `${type} has no voice, so a ${type} note would be silent`);
    }
    assert.deepEqual([...NOTE_VOICE_TYPES].sort(), [...NOTE_TYPES].sort(), 'NOTE_VOICE_TYPES is not the live tuple');
  });

  test('the table has no entry the note-type union does not know', () => {
    // The other direction: a stray key would be dead configuration that still *looks* like a voice
    // a caller could pass, and `noteVoiceFor` takes a `NoteType`, so nothing could ever reach it.
    for (const key of Object.keys(NOTE_VOICE_FOR)) {
      assert.ok((NOTE_TYPES as readonly string[]).includes(key), `${key} is in the voice table but is not a note type`);
    }
    assert.equal(Object.keys(NOTE_VOICE_FOR).length, NOTE_TYPES.length);
  });

  test('every voice is one of the live SFX names', () => {
    // `Record<NoteType, SfxName>` says this by type; the runtime check catches a cast or a value
    // fed in from elsewhere, and it is what makes the registry scan below meaningful.
    for (const type of NOTE_TYPES) {
      assert.ok(
        (SFX_NAMES as readonly string[]).includes(NOTE_VOICE_FOR[type]),
        `${NOTE_VOICE_FOR[type]} (for ${type}) is not in SFX_NAMES, so the registry cannot resolve it`,
      );
    }
  });

  test('registry.ts requires every file the table names', () => {
    // A text scan for `sfx.test.ts`'s reason: importing `registry.ts` under `tsx --test` throws on the
    // first `.m4a`. A voice that is a legal `SfxName` but absent from the registry bundles as
    // `undefined` and silences a whole note type without failing anything else.
    for (const type of NOTE_TYPES) {
      const voice = NOTE_VOICE_FOR[type];
      assert.ok(
        REGISTRY_SOURCE.includes(`require('../../assets/audio/sfx/${voice}.m4a')`),
        `registry.ts has no require() for sfx/${voice}.m4a (the ${type} voice), so it would bundle as undefined`,
      );
    }
  });

  test('the registry’s NOTE_VOICES names the same type → file mapping', () => {
    // The registry holds `Record<NoteType, AssetModule>` because only a `require()` can make a
    // bundle handle; its *keys* are the mapping the route walks. Pinned as text because the record
    // itself cannot be imported, and as one assertion per type so a failure names the type.
    for (const type of NOTE_TYPES) {
      const expected = new RegExp(`${type}: SFX\\['${NOTE_VOICE_FOR[type]}'\\]`);
      assert.ok(
        expected.test(REGISTRY_SOURCE),
        `registry.ts#NOTE_VOICES does not map ${type} to ${NOTE_VOICE_FOR[type]}; the route would load the wrong file`,
      );
    }
  });

  test('two note types never share a voice', () => {
    // The whole point: distinct feedback. Two types on one file is a chart where a break and a tap
    // are indistinguishable by ear, which is the bug this change exists to remove.
    const voices = NOTE_TYPES.map(type => NOTE_VOICE_FOR[type]);
    assert.equal(new Set(voices).size, voices.length, `two note types share a voice: ${voices.join(', ')}`);
  });

  test('the table is frozen, so a caller cannot retune a note', () => {
    assert.ok(Object.isFrozen(NOTE_VOICE_FOR));
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The lookup is a function of the type, and of nothing else                */
/* -------------------------------------------------------------------------- */

describe('noteVoiceFor depends only on the note type', () => {
  test('it returns the table’s entry for a type', () => {
    for (const type of NOTE_TYPES) {
      assert.equal(noteVoiceFor(type), NOTE_VOICE_FOR[type]);
    }
  });

  test('the same type twice always gives the same voice — there is no rotation left', () => {
    /*
     * This is the regression stated as a property. The old play site was
     * `players[noteIndex % players.length]`, so "the same type" could be three different sounds
     * depending on where the note sat in the chart. The signature here takes no index, so the only
     * way to express a rotation would be to change it — and this test is what would notice.
     */
    for (const type of NOTE_TYPES) {
      const first = noteVoiceFor(type);
      const second = noteVoiceFor(type);
      assert.equal(first, second, `${type} gave ${first} then ${second}`);
    }
  });

  test('two notes of different types give different voices', () => {
    // The converse, and the user-facing claim: the pitch tells you *what* you hit.
    for (const a of NOTE_TYPES) {
      for (const b of NOTE_TYPES) {
        if (a === b) continue;
        assert.notEqual(noteVoiceFor(a), noteVoiceFor(b), `${a} and ${b} both play ${noteVoiceFor(a)}`);
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The generator and the app agree                                         */
/* -------------------------------------------------------------------------- */

describe('the generator records the same type → voice mapping', () => {
  test('each voice’s manifest noteType is the type the app maps to it', () => {
    // The mirror across the Node/Metro boundary, asserted rather than trusted. A voice authored for
    // the wrong type in `tools/synth/sfx.mjs` would otherwise be correct in the app and wrong in the
    // file — and the ear would learn the wrong sound.
    for (const type of NOTE_TYPES) {
      const voice = NOTE_VOICE_FOR[type];
      assert.equal(
        manifestNoteType(voice),
        type,
        `manifest.json says ${voice} is the ${String(manifestNoteType(voice))} voice, but noteVoice.ts maps ${type} to it`,
      );
    }
  });

  test('the manifest names exactly the five mapped files, one per type', () => {
    const mapped = NOTE_TYPES.map(type => NOTE_VOICE_FOR[type]).sort();
    const recorded = [...TAP_OUTPUTS.keys()].map(id => id.replace('sfx/', '')).sort();
    assert.deepEqual(recorded, mapped, 'the manifest’s tap family and the voice table do not name the same files');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The five voices are audibly distinct, read from the manifest             */
/* -------------------------------------------------------------------------- */

describe('the five voices separate by measured spectral centroid', () => {
  test('every pair is at least 25% apart', () => {
    /*
     * The app-side copy of `tools/build-assets.mjs`'s gate. The build is the primary check — it
     * measures the encoded bytes every time it runs — but a manifest committed from a build whose
     * numbers had converged would otherwise reach the app with nothing to notice it. Reported with
     * the pair and the percentage so a failure says which two voices merged.
     *
     * Measured on the delivered files: hold 4564 Hz, flick 2867 Hz, tap 1705 Hz, laneChange 1169 Hz,
     * break 823 Hz — the closest pair is 42.1% apart.
     */
    const voices = NOTE_TYPES.map(type => ({ type, voice: NOTE_VOICE_FOR[type], hz: manifestCentroid(NOTE_VOICE_FOR[type]) }));
    for (let i = 0; i < voices.length; i += 1) {
      for (let j = i + 1; j < voices.length; j += 1) {
        const a = voices[i];
        const b = voices[j];
        const lower = Math.min(a.hz, b.hz);
        const higher = Math.max(a.hz, b.hz);
        const separation = (higher - lower) / lower;
        assert.ok(
          separation >= MIN_CENTROID_SEPARATION,
          `${a.type} (${a.voice}, ${a.hz} Hz) and ${b.type} (${b.voice}, ${b.hz} Hz) are only ` +
            `${(separation * 100).toFixed(1)}% apart — they would read as one sound`,
        );
      }
    }
  });

  test('the ordering of the five is the one the file documentation claims', () => {
    // `noteVoice.ts` describes hold as "the highest", break as "the lowest" and tap as "the middle".
    // A re-render that inverts those would leave the prose lying in a way only a listener would find.
    assert.ok(manifestCentroid('tap-4') > manifestCentroid('tap-2'), 'hold is no longer brighter than flick');
    assert.ok(manifestCentroid('tap-5') < manifestCentroid('tap-3'), 'break is no longer the lowest voice');
    assert.ok(manifestCentroid('tap-2') > manifestCentroid('tap-1'), 'flick is no longer brighter than tap');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. noteVoice.ts stays reachable from Node                                  */
/* -------------------------------------------------------------------------- */

describe('noteVoice.ts stays importable under tsx --test', () => {
  test('its only import is the type-only one', () => {
    // The reason this whole file can exist. A `require()` of an `.m4a` (or an import of the registry
    // that holds one) is a `SyntaxError` under `tsx --test`, so the split between this policy and the
    // registry is not a style choice.
    const imports = NOTE_VOICE_SOURCE.match(/^import .*$/gm) ?? [];
    assert.equal(imports.length, 1, `noteVoice.ts has ${imports.length} import statements; it must have exactly one`);
    assert.ok(
      /^import type \{ NoteType, SfxName \} from '@\/assets\/types';$/.test(imports[0]),
      `noteVoice.ts's one import is not the type-only NoteType/SfxName import: ${imports[0]}`,
    );
  });

  test('no registry, no player, no React, no store', () => {
    for (const forbidden of ['@/assets/registry', 'expo-audio', "from 'react'", 'createAudioPlayer', '@/state']) {
      assert.ok(!NOTE_VOICE_SOURCE.includes(forbidden), `noteVoice.ts reaches for ${forbidden}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The route: the type selects the voice, and no index rotation survives    */
/* -------------------------------------------------------------------------- */

describe('app/game.tsx plays the note type’s voice', () => {
  test('the play site looks the player up by the judged note’s type', () => {
    // One line, one claim: the *type* is what selects the sound. A missed edit here that kept the
    // index rotation would still compile, still play, and still tell the player nothing.
    assert.ok(
      /notePlayers\.current\[noteVoiceFor\(lastJudgedTiming\.type\)\]/.test(GAME_SOURCE),
      'app/game.tsx does not resolve the note voice from the judged note’s type',
    );
  });

  test('no note-index arithmetic survives in the route', () => {
    // The removed line, in the two shapes it could come back: the modulo it used, and a bare
    // `noteIndex` read inside the play effect. `noteIndex` is still legitimately used elsewhere (the
    // diagnostics sample carries it), so the check is scoped to the arithmetic and the lookup.
    assert.ok(!/noteIndex\s*%/.test(GAME_SOURCE), 'app/game.tsx still takes a modulo of the note index');
    assert.ok(
      !/players\[\s*lastJudgedTiming\.noteIndex/.test(GAME_SOURCE),
      'app/game.tsx still indexes the player set by note index',
    );
  });

  test('one player is created per voice, walked from the closed type tuple', () => {
    // The five-players claim, and the reason it is a loop over `NOTE_VOICE_TYPES` rather than five
    // literals: a sixth note type becomes a `typecheck` failure in `NOTE_VOICES` and appears here
    // for free, instead of being a sixth literal nobody remembers to add.
    assert.ok(/for \(const type of NOTE_VOICE_TYPES\)/.test(GAME_SOURCE), 'the player loop is not over NOTE_VOICE_TYPES');
    assert.ok(
      /createAudioPlayer\(NOTE_VOICES\[type\]\)/.test(GAME_SOURCE),
      'the route does not resolve each voice through the registry’s NOTE_VOICES',
    );
    const creates = GAME_SOURCE.match(/createAudioPlayer\(/g) ?? [];
    assert.equal(creates.length, 1, `app/game.tsx calls createAudioPlayer ${creates.length} times; it must be one loop`);
  });

  test('a voice whose player failed is a silent note, not a crash', () => {
    // The map is `Partial<Record<NoteType, AudioPlayer>>` precisely so a failed `createAudioPlayer`
    // costs one voice. The guard is asserted at the play site, where a `possibly undefined` access
    // would otherwise throw inside an effect and take the run down.
    assert.ok(/if \(player === undefined\) return;/.test(GAME_SOURCE), 'a missing voice player is not guarded');
  });

  test('the players are still gated by Tap Sounds and still released on unmount', () => {
    // Both are decision-6 behaviour this change must not disturb: nothing is created with the
    // setting off, and `createAudioPlayer` never releases itself.
    assert.ok(/if \(!runTapSounds\) return undefined;/.test(GAME_SOURCE), 'the voice players are no longer gated by tapSounds');
    const cleanupAt = GAME_SOURCE.indexOf('notePlayers.current = {};');
    assert.notEqual(cleanupAt, -1, 'the unmount cleanup no longer clears the voice map');
    assert.ok(GAME_SOURCE.indexOf('player.remove()') > cleanupAt, 'remove() is outside the unmount cleanup');
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The gated judgement effect stays where the instrumentation scan expects  */
/* -------------------------------------------------------------------------- */

describe('the voice effect is still the second lastJudgedTiming-keyed effect', () => {
  test('the judgement append is still keyed on lastJudgedIndex before it', () => {
    /*
     * `tapInstrumentation.test.ts` locates the judgement append's dependency array as "the first
     * `}, [lastJudged` after the judgement event literal", and its header names this file's effect
     * as the *second* `[lastJudgedTiming]`-keyed one. Adding a third — or reordering these two —
     * would silently make that scan assert about the wrong effect, so the ordering is pinned here as
     * well: the append comes first in source order, the sound second.
     */
    const judgementAt = GAME_SOURCE.indexOf("kind: 'judgement'");
    const appendDepsAt = GAME_SOURCE.indexOf('}, [lastJudged', judgementAt);
    const soundLookupAt = GAME_SOURCE.indexOf('noteVoiceFor(lastJudgedTiming.type)');
    assert.notEqual(judgementAt, -1, 'the judgement append is gone');
    assert.notEqual(appendDepsAt, -1, 'the judgement append has no dependency array');
    assert.notEqual(soundLookupAt, -1, 'the voice lookup is gone');
    assert.ok(
      appendDepsAt < soundLookupAt,
      'the voice effect now precedes the judgement append, so tapInstrumentation.test.ts would read the wrong effect',
    );
  });
});
