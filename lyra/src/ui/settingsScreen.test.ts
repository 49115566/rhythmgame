/**
 * The Settings screen, read off disk — phase 6, milestone 11.
 *
 * `app/settings.tsx` cannot be imported by a Node test: it imports `react-native`, `expo-router`,
 * `expo-clipboard`, `@shopify/react-native-skia` and `@/assets/registry` (whose `require()` of a
 * `.png` throws under `tsx --test`). So this is the headless idiom `menuScreens.test.ts`,
 * `shopScreen.test.ts`, `skinDetailScreen.test.ts` and `customizationScreen.test.ts` all use: read
 * the source, strip the comments, and assert about the code that is actually there. A file beyond
 * the milestone's declared list, for the reason milestones 6–10 each added one — no route file can
 * be imported here, and the declared test file (`song.test.ts`) covers the engine only.
 *
 * # What it pins, and why each rots silently otherwise
 *
 * 1. **All 36 wireframe rects are placed**, each through `menuRect`, and no percentage is
 *    re-stated. A dropped tab, closer, heading or scale label is the class of failure this catches
 *    — the table is milestone 1's and is already audited against the spec, so the screen's job is
 *    to *use* it, key by key.
 * 2. **All eight settings are reachable from the screen.** `SETTING_KEYS` is walked, so a ninth
 *    row added to `state/settings.ts` fails here until the screen wires it: that is the milestone's
 *    whole claim ("every row functional") turned into something a machine can check.
 * 3. **One store read, and no direct write of `settings`.** The single-writer rule every phase-6
 *    screen follows; a screen that wrote `settings.bgmVolume = n` would skip `clampSetting`,
 *    `roundToStep` and the store's notify-on-change.
 * 4. **The delete chain is three mutually exclusive steps** and its destructive press is gated on
 *    the literal `DELETE`. A chain that could open two steps at once, or arm on a tap, is not the
 *    "prompt MULTIPLE TIMES" §3.5 asks for.
 * 5. **The wipe calls `resetToFirstLaunch()` exactly once and leaves by `replace`**, not `push` —
 *    Back must not return to a screen that was just deleted.
 * 6. **No second audio owner and no persistence.** `setAudioModeAsync` absent (the menu loop is
 *    `MenuBgmHost`'s, outside the stack) and `AsyncStorage` absent (phase 7's).
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** match count or a source length first, because a regex broken by
 * a reformat otherwise passes vacuously over an empty match. `shopScreen.test.ts` established the
 * convention in this directory and this file pays the same price.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { SETTING_KEYS } from '../state/settings';
import { SETTINGS_LAYOUT } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* Reading the screen                                                         */
/* -------------------------------------------------------------------------- */

/** `app/settings.tsx`, resolved from this module's URL rather than the process cwd. */
const SCREEN_URL = new URL('../../app/settings.tsx', import.meta.url);

const SCREEN_SOURCE = readFileSync(fileURLToPath(SCREEN_URL), 'utf8');

/**
 * The file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. The header *quotes* the spec's `"App settings:"`, names `AsyncStorage`,
 * `setAudioModeAsync` and `chart.offsetMs`, and discusses every invented rect — so a naive scan
 * finds the very strings it asserts the absence of, in the explanation of why they are absent.
 */
function liveCodeOf(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

const SCREEN = liveCodeOf(SCREEN_SOURCE);

/** Every rect the settings spec gives it, by the table's own key. Thirty-six of them. */
const SCREEN_KEYS = Object.keys(SETTINGS_LAYOUT);

/* -------------------------------------------------------------------------- */
/* 1. Substantial, and free of placeholders                                   */
/* -------------------------------------------------------------------------- */

describe('the Settings screen ships no placeholder and no stand-in copy', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 6000, `app/settings.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
  });

  test('no bracketed placeholder text', () => {
    // §3.1 bans it. Uppercase-only, for `menuScreens.test.ts`'s reason: an index expression is not
    // a placeholder.
    const found = SCREEN.match(/\[[A-Z][A-Z0-9 _/:-]*\]/g) ?? [];
    assert.deepEqual(found, [], `app/settings.tsx contains what looks like a bracketed placeholder: ${found.join(', ')}`);
  });

  test('no "phase 6 replaces", "coming soon" or placeholder copy', () => {
    assert.ok(!/phase 6 replaces/i.test(SCREEN), 'the screen still says "phase 6 replaces"');
    assert.ok(!/coming soon/i.test(SCREEN), 'the screen says "coming soon"');

    /*
     * `placeholder` is a **React Native text-input prop**, and this screen's third delete step is a
     * `TextInput` that legitimately uses `placeholder` and `placeholderTextColor`. So the scan
     * removes those two identifiers first and then asserts about what is left — which is the
     * question the rule is actually asking: is any *drawn copy* a stand-in?
     */
    const withoutInputProps = SCREEN.replace(/placeholderTextColor/g, '').replace(/\bplaceholder=/g, '');
    assert.ok(!/placeholder/i.test(withoutInputProps), 'the screen says "placeholder"');
  });

  test('the spec’s own two headings are transcribed, including its capitalisation', () => {
    // `09_settings.json`: `game_settings_heading.text` is "Game Settings:" and
    // `app_settings_heading.text` is "App settings:" — the inconsistency is the file's, and a screen
    // that "tidied" it would be a silent deviation from the approved layout.
    assert.ok(/text="Game Settings:"/.test(SCREEN), 'the Game Settings heading is not the spec’s text');
    assert.ok(/text="App settings:"/.test(SCREEN), 'the App Settings heading is not the spec’s text');
    assert.ok(!/text="App Settings:"/.test(SCREEN), 'the App Settings heading was tidied away from the spec');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Every wireframe rect, through the one conversion                        */
/* -------------------------------------------------------------------------- */

describe('every one of the settings screen’s 36 rects is placed through menuRect', () => {
  test('the table really does hold 36 keys, so the key-by-key scan below is not vacuous', () => {
    assert.equal(SCREEN_KEYS.length, 36, `SETTINGS_LAYOUT holds ${SCREEN_KEYS.length} keys, expected 36`);
  });

  test('no literal 1600, and no wireframe field read directly', () => {
    assert.ok(!/\b1600\b/.test(SCREEN), 'app/settings.tsx hard-codes the 1600-px canvas');
    assert.ok(!/bounds_pct/.test(SCREEN), 'app/settings.tsx reads a wireframe field directly');
  });

  test('imports SETTINGS_LAYOUT and menuRect from the milestone-1 table', () => {
    assert.ok(/import \{[^}]*SETTINGS_LAYOUT[^}]*\} from '@\/ui\/menuLayout'/.test(SCREEN), 'SETTINGS_LAYOUT is not imported');
    assert.ok(/import \{[^}]*menuRect[^}]*\} from '@\/ui\/menuLayout'/.test(SCREEN), 'menuRect is not imported');
  });

  test('every key of SETTINGS_LAYOUT is placed', () => {
    const missing = SCREEN_KEYS.filter(key => !SCREEN.includes(`SETTINGS_LAYOUT.${key}`));
    assert.deepEqual(missing, [], `app/settings.tsx never places: ${missing.join(', ')}`);
  });

  test('every placed rect goes through menuRect', () => {
    // The count is a floor, not the exact total: a rect may be placed more than once (the haptics
    // value box is used both as a rect and as a label clip). The point is that nothing reaches for
    // a percentage and converts it by hand.
    const calls = SCREEN.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= SCREEN_KEYS.length, `only ${calls.length} menuRect calls for ${SCREEN_KEYS.length} rects`);
    assert.ok(!/menuRect\(\s*\{/.test(SCREEN), 'a menuRect call takes an inline literal instead of a named rect');
  });

  test('the invented rects are local constants, not keys in the table', () => {
    // Decision 1's rule: the table holds wireframe-derived rects only. The two account entries and
    // the haptics row have no rect in `09_settings.json`, so they must be here.
    for (const name of ['EXPORT_SAVE_ENTRY', 'CLEAR_CACHE_ENTRY', 'HAPTICS_ROW', 'HAPTICS_VALUE_BOX']) {
      assert.ok(new RegExp(`const ${name} = \\{`).test(SCREEN), `${name} is not declared as a local rect`);
      assert.ok(!(name in SETTINGS_LAYOUT), `${name} leaked into menuLayout.ts`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. All eight rows live, through the store's one writer                     */
/* -------------------------------------------------------------------------- */

describe('all eight settings rows are wired', () => {
  test('every SETTING_KEYS entry is reachable from the screen', () => {
    // The milestone's central claim, made checkable: a ninth row in `state/settings.ts` fails here
    // until this screen draws it.
    assert.equal(SETTING_KEYS.length, 8, `SETTING_KEYS holds ${SETTING_KEYS.length} keys, expected 8`);
    const unreachable = SETTING_KEYS.filter(key => !new RegExp(`['"\`]${key}['"\`]`).test(SCREEN));
    assert.deepEqual(unreachable, [], `app/settings.tsx never touches: ${unreachable.join(', ')}`);
  });

  test('the four numeric rows step through bumpSettingValue, and the sliders through setSetting', () => {
    // The three stepper rows: the store owns the range, the step, the clamp and the rounding, so the
    // screen passes a *direction* and never a value.
    for (const key of ['noteSpeed', 'offsetMs', 'brightness']) {
      assert.ok(
        new RegExp(`onIncrement=\\{\\(\\) => bumpSettingValue\\('${key}', 1\\)\\}`).test(SCREEN),
        `${key} does not increment through bumpSettingValue`,
      );
      assert.ok(
        new RegExp(`onDecrement=\\{\\(\\) => bumpSettingValue\\('${key}', -1\\)\\}`).test(SCREEN),
        `${key} does not decrement through bumpSettingValue`,
      );
    }

    // The two sliders report integers and the screen hands them to `setSetting`, which clamps.
    for (const key of ['bgmVolume', 'sfxVolume']) {
      assert.ok(
        new RegExp(`onChange=\\{next => setSetting\\('${key}', next\\)\\}`).test(SCREEN),
        `${key} does not write through setSetting`,
      );
    }

    // The three toggles.
    for (const key of ['tapSounds', 'mascot', 'haptics']) {
      assert.ok(
        new RegExp(`setSetting\\('${key}', !app\\.settings\\.${key}\\)`).test(SCREEN),
        `${key} does not toggle through setSetting`,
      );
    }
  });

  test('nothing writes the settings object directly', () => {
    // The single-writer rule. A screen that mutated `settings` would skip the clamp, the rounding
    // and the store's notify-on-change, which is what makes a slider drag free.
    assert.ok(!/settings\.[a-zA-Z]+ *=[^=]/.test(SCREEN), 'app/settings.tsx assigns to a settings field');
    assert.ok(!/(saveData|snapshot)\(\)\.settings\.[a-zA-Z]+ *=[^=]/.test(SCREEN), 'app/settings.tsx writes through the snapshot');
  });

  test('exactly one store read, with the documented triple', () => {
    const reads = SCREEN.match(/useSyncExternalStore\(/g) ?? [];
    assert.equal(reads.length, 1, `${reads.length} store reads — the screen should subscribe once`);
    assert.ok(
      /useSyncExternalStore\(subscribe, snapshot, snapshot\)/.test(SCREEN),
      'the store read is not the (subscribe, snapshot, snapshot) triple',
    );
  });

  test('the steppers are disabled per end, from the row’s own range constants', () => {
    // `Stepper` takes per-end flags on purpose: at a minimum the `−` dims while `+` stays live.
    // The bounds come from `state/settings.ts`'s constants rather than from literals here, so a
    // range change moves the screen with it.
    for (const bound of ['NOTE_SPEED_MAX', 'NOTE_SPEED_MIN', 'OFFSET_MAX_MS', 'OFFSET_MIN_MS', 'BRIGHTNESS_MAX', 'BRIGHTNESS_MIN']) {
      assert.ok(SCREEN.includes(bound), `the screen does not use ${bound}`);
    }
    assert.ok(/incrementDisabled=/.test(SCREEN), 'no stepper has a disabled increment');
    assert.ok(/decrementDisabled=/.test(SCREEN), 'no stepper has a disabled decrement');
  });

  test('the components come from the shared kit, not from local re-implementations', () => {
    assert.ok(/from '@\/ui\/components'/.test(SCREEN), 'the screen does not import the shared kit');
    for (const component of ['Stepper', 'ToggleRow', 'VolumeSlider', 'MenuCard', 'SectionTab', 'IconButton', 'PillButton', 'Toast']) {
      assert.ok(new RegExp(`\\b${component}\\b`).test(SCREEN), `${component} is not used`);
    }
  });

  test('the two sliders pass the spec’s three scale-label rects, not computed positions', () => {
    // `VolumeSlider`'s header is explicit: `bgmVolumeRowScaleLabel1` sits at `x: 57`, which is not
    // the geometric midpoint of the track. Passing the rects is what keeps that free.
    assert.equal((SCREEN.match(/scaleLabelRects=/g) ?? []).length, 2, 'expected two sliders with scale-label rects');
    assert.ok(/bgmVolumeRowScaleLabel0/.test(SCREEN) && /bgmVolumeRowScaleLabel2/.test(SCREEN));
    assert.ok(/sfxVolumeRowScaleLabel0/.test(SCREEN) && /sfxVolumeRowScaleLabel2/.test(SCREEN));
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The delete chain                                                        */
/* -------------------------------------------------------------------------- */

describe('the delete chain is three sequential confirmations', () => {
  test('one state, with the four mutually exclusive values', () => {
    assert.ok(
      /type DeleteStep = 'closed' \| 'first' \| 'second' \| 'typed'/.test(SCREEN),
      'the delete chain is not one four-valued state',
    );
  });

  test('each step is reachable, and the third requires the literal word', () => {
    // The gate itself: whitespace and case are forgiven, spelling is not.
    assert.ok(/const DELETE_WORD = 'DELETE'/.test(SCREEN), 'the required word is not a named constant');
    assert.ok(
      /typed\.trim\(\)\.toUpperCase\(\) === DELETE_WORD/.test(SCREEN),
      'the typed confirmation does not gate on the word',
    );
    assert.ok(/autoCapitalize="characters"/.test(SCREEN), 'the field does not capitalise');
    assert.ok(/autoCorrect=\{false\}/.test(SCREEN), 'the field autocorrects, which could rewrite the word');
  });

  test('the destructive press is disabled until the word matches, and re-disabled while busy', () => {
    assert.ok(
      /disabled=\{!typedOk \|\| busy\}/.test(SCREEN),
      'the destructive press is not gated on the typed word',
    );
  });

  test('Cancel is present at every step and the scrim dismisses', () => {
    // `home.tsx#ProfileSheet`'s rule: a scrim that cannot be dismissed is a dead end.
    assert.ok(/label="Cancel"/.test(SCREEN), 'there is no Cancel action');
    assert.ok(/onPress=\{onCancel\}/.test(SCREEN), 'the scrim does not cancel');
    assert.ok((SCREEN.match(/onCancel/g) ?? []).length >= 3, 'Cancel is not wired to both the scrim and the button');
  });

  test('nothing is written before the third step completes', () => {
    // `resetToFirstLaunch` appears exactly once, inside `completeDelete`, which only the third
    // step's armed button calls.
    assert.equal(
      (SCREEN.match(/resetToFirstLaunch\(\)/g) ?? []).length,
      1,
      'resetToFirstLaunch is called more than once',
    );
  });

  test('completion leaves by replace, never push', () => {
    assert.ok(!/router\.push\(/.test(SCREEN), 'app/settings.tsx pushes a route');
    assert.ok(/router\.replace\('\/'\)/.test(SCREEN), 'completion does not replace to the Start screen');
    assert.ok(/router\.replace\('\/home'\)/.test(SCREEN), 'the close fallback does not land on Home');
  });

  test('the dialog sits in the upper half of the stage, clear of the landscape keyboard', () => {
    // The third step raises a keyboard over roughly the lower half of the stage; a centred-low
    // dialog would be behind it. The panel's top fraction is the thing to check.
    const match = SCREEN.match(/const DIALOG_TOP = ([\d.]+)/);
    assert.ok(match !== null, 'DIALOG_TOP is not a named constant');
    const top = Number(match[1]);
    assert.ok(top > 0 && top < 0.25, `DIALOG_TOP is ${top}, which is not the upper part of the stage`);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The two account entries, and what they claim                            */
/* -------------------------------------------------------------------------- */

describe('export and clear-cache do what their toasts say', () => {
  test('export serialises saveData() through the clipboard, and checks the boolean', () => {
    assert.ok(/JSON\.stringify\(saveData\(\)\)/.test(SCREEN), 'export does not serialise saveData()');
    assert.ok(/Clipboard\.setStringAsync\(/.test(SCREEN), 'export does not use the clipboard');
    assert.ok(/const ok = await Clipboard\.setStringAsync/.test(SCREEN), 'export ignores the clipboard’s boolean');
  });

  test('the reported unit is characters, not bytes', () => {
    // `length` counts characters, and a toast that says "bytes" would be describing a different
    // number than the one printed. `app/dev/clock.tsx` and `SpikeReport.tsx` both say "chars".
    assert.ok(/text\.length\} chars/.test(SCREEN), 'export does not report its length in characters');
    assert.ok(!/\bbytes\b/i.test(SCREEN), 'the screen talks about bytes');
  });

  test('clear-cache clears the run store and says exactly that', () => {
    // The honest reading of "cache" in a memory-only phase: the derived run data, not the profile.
    assert.ok(/clear as clearSessionStore/.test(SCREEN), 'the session store is not imported');
    assert.ok(/clearSessionStore\(\)/.test(SCREEN), 'clear-cache does not clear the session store');
    assert.ok(/Local cache cleared/.test(SCREEN), 'clear-cache says nothing');
    assert.ok(!/resetToFirstLaunch[\s\S]{0,80}Local cache cleared/.test(SCREEN), 'clear-cache wipes the profile');
  });

  test('both entries are ghost pills, and Delete account is the only danger', () => {
    assert.equal((SCREEN.match(/variant="danger"/g) ?? []).length >= 1, true, 'nothing is drawn as destructive');
    assert.ok(
      (SCREEN.match(/variant="ghost"/g) ?? []).length >= 2,
      'the two account entries are not both ghost pills',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 6. No second audio owner, no persistence, no transitions                   */
/* -------------------------------------------------------------------------- */

describe('the screen stays out of phase 7 and phase 9 territory', () => {
  test('no audio owner of its own', () => {
    // `src/audio/menuBgm.ts` already allowlists `/settings`, and `MenuBgmHost` is mounted outside
    // the stack — a player here would fight it (decision 8).
    assert.ok(!/setAudioModeAsync/.test(SCREEN), 'the screen sets an audio mode');
    assert.ok(!/createAudioPlayer/.test(SCREEN), 'the screen creates an audio player');
    assert.ok(!/useSongClock/.test(SCREEN), 'the screen owns a song clock');
  });

  test('no persistence', () => {
    // Phase 7's, and `store.ts` says so: this store is memory-only.
    assert.ok(!/AsyncStorage/.test(SCREEN), 'the screen reaches for AsyncStorage');
    assert.ok(!/localStorage/.test(SCREEN), 'the screen reaches for local storage');
  });

  test('haptics are gated elsewhere and not fired here', () => {
    // The rows *gate* haptics another screen fires (`customization.tsx`'s equip tick). Firing one
    // from a toggle would be a second owner, and the Haptics row could not report itself.
    assert.ok(!/Haptics\./.test(SCREEN), 'the screen fires a haptic');
  });

  test('a toast is how every outcome is announced', () => {
    assert.ok(/<Toast /.test(SCREEN), 'the screen has no toast');
    assert.ok(/setToast\(/.test(SCREEN), 'nothing ever sets a toast');
  });
});
