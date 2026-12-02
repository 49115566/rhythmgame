/**
 * The settings rows — phase 6, milestone 2.
 *
 * The defaults are audited against `09_settings.json` itself rather than restated here, so a default
 * cannot drift from the wireframe without a red test. Then four arithmetic claims, each of which is
 * a bug a player would see on a device:
 *
 * - every row clamps at **both** ends, because a stepper with an inert end is a broken button;
 * - `1.0` stepped by `+0.1` thirty times is **exactly** `4.0`, because `3.9999999999999996` in a
 *   value box is the float-dust bug at 0.1 steps;
 * - no value's `String()` carries more decimals than its own step, which is the same claim one
 *   layer out;
 * - the brightness default equals `Playfield.tsx#BACKGROUND_BRIGHTNESS_DEFAULT`, asserted by
 *   reading that file's source — the module cannot be imported, because it pulls in Skia.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { NOTE_SPEED_DEFAULT } from '@/game/tuning';
import {
  BGM_VOLUME_DEFAULT,
  BRIGHTNESS_DEFAULT,
  BRIGHTNESS_MAX,
  BRIGHTNESS_MIN,
  BRIGHTNESS_STEP,
  HAPTICS_DEFAULT,
  MASCOT_DEFAULT,
  NOTE_SPEED_MAX,
  NOTE_SPEED_MIN,
  NOTE_SPEED_STEP,
  OFFSET_MAX_MS,
  OFFSET_MIN_MS,
  RANGES,
  SETTING_KEYS,
  SFX_VOLUME_DEFAULT,
  TAP_SOUNDS_DEFAULT,
  VOLUME_MAX,
  VOLUME_MIN,
  bumpSetting,
  clampSetting,
  decimalsOf,
  formatSetting,
  initialSettings,
  roundToStep,
  stepFor,
  type NumericSettingKey,
  type SettingKey,
  type Settings,
} from '@/state/settings';

/* -------------------------------------------------------------------------- */
/* The wireframe                                                              */
/* -------------------------------------------------------------------------- */

type SettingRow = {
  id: string;
  value?: string;
  stepper?: { increment: { text: string }; decrement: { text: string } };
};

const settings = JSON.parse(
  readFileSync(new URL('../../../wireframes/09_settings.json', import.meta.url), 'utf8'),
) as { elements: SettingRow[] };

/** The rows that draw a value, keyed by the wireframe's element id → our setting key. */
const WIREFRAME_ROWS: readonly (readonly [string, SettingKey])[] = [
  ['note_speed_row', 'noteSpeed'],
  ['offset_row', 'offsetMs'],
  ['background_brightness_row', 'brightness'],
  ['tap_sounds_row', 'tapSounds'],
  ['mascot_row', 'mascot'],
  ['bgm_volume_row', 'bgmVolume'],
  ['sfx_volume_row', 'sfxVolume'],
];

function wireframeRow(id: string): SettingRow {
  const row = settings.elements.find(candidate => candidate.id === id);
  assert.ok(row !== undefined, `09_settings.json has no ${id}`);
  return row;
}

describe('the defaults against 09_settings.json', () => {
  test('seven rows, and each first-launch value is the row’s own text', () => {
    const defaults = initialSettings();

    for (const [elementId, key] of WIREFRAME_ROWS) {
      const row = wireframeRow(elementId);
      assert.ok(row.value !== undefined, `${elementId} draws no value`);
      assert.equal(
        formatSetting(key, defaults[key]),
        row.value,
        `${key}: formatSetting gives "${formatSetting(key, defaults[key])}", the wireframe "${row.value}"`,
      );
    }
  });

  test('the seven rows are the whole numeric set bar Haptics, which the sketch does not draw', () => {
    const covered = new Set<SettingKey>(WIREFRAME_ROWS.map(([, key]) => key));
    const uncovered = SETTING_KEYS.filter(key => !covered.has(key));
    // §3.6/§3.5 add the haptics toggle "not in the sketch"; anything else uncovered is a row this
    // test does not audit, which would be a silent hole.
    assert.deepEqual(uncovered, ['haptics']);
    assert.equal(HAPTICS_DEFAULT, true);
  });

  test('the stepper labels are the row’s own step, sign and decimals', () => {
    for (const [elementId, key] of WIREFRAME_ROWS) {
      const row = wireframeRow(elementId);
      if (row.stepper === undefined) continue;

      const step = stepFor(key);
      assert.ok(step !== null, `${key} is a stepper row with no step`);

      // `+0.1` / `-0.1` / `+10` — the wireframe's text, rebuilt from the constants, so a step
      // change that leaves the label behind is a red test.
      const expected = step.toFixed(decimalsOf(step));
      assert.equal(row.stepper.increment.text, `+${expected}`, `${elementId}: increment label`);
      assert.equal(row.stepper.decrement.text, `-${expected}`, `${elementId}: decrement label`);
    }
  });

  test('the defaults are §3.5’s numbers, and the note speed is tuning.ts’s', () => {
    // §3.5 states these outright: "BGM Volume slider (0–100, default 75), SFX Volume (0–100, default
    // 73)". Restated so the constants are checked against the prose as well as the wireframe.
    assert.equal(BGM_VOLUME_DEFAULT, 75);
    assert.equal(SFX_VOLUME_DEFAULT, 73);
    assert.equal(VOLUME_MIN, 0);
    assert.equal(VOLUME_MAX, 100);
    assert.equal(TAP_SOUNDS_DEFAULT, true);
    assert.equal(MASCOT_DEFAULT, true);
    // The note speed's default is imported, not copied, so this compares one definition to itself
    // through the initial-state function: it catches a rename, not a drift.
    assert.equal(initialSettings().noteSpeed, NOTE_SPEED_DEFAULT);
    assert.equal(NOTE_SPEED_STEP, 0.1);
  });

  test('initialSettings() hands back a fresh object every call', () => {
    const first = initialSettings();
    const second = initialSettings();
    assert.notEqual(first, second, 'two calls returned the same object');
    assert.deepEqual(first, second);
  });
});

/* -------------------------------------------------------------------------- */
/* The clamp                                                                  */
/* -------------------------------------------------------------------------- */

describe('clampSetting', () => {
  /** One representative value per numeric row, and its two ends. */
  const rows: readonly (readonly [NumericSettingKey, number, number, number])[] = [
    ['noteSpeed', NOTE_SPEED_MIN, NOTE_SPEED_MAX, 11],
    ['offsetMs', OFFSET_MIN_MS, OFFSET_MAX_MS, 0],
    ['brightness', BRIGHTNESS_MIN, BRIGHTNESS_MAX, 50],
    ['bgmVolume', VOLUME_MIN, VOLUME_MAX, 75],
    ['sfxVolume', VOLUME_MIN, VOLUME_MAX, 73],
  ];

  test('every numeric row clamps at both ends and is idempotent in the middle', () => {
    for (const [key, min, max, middle] of rows) {
      assert.equal(clampSetting(key, min - 1000), min, `${key}: below the floor`);
      assert.equal(clampSetting(key, max + 1000), max, `${key}: above the ceiling`);
      assert.equal(clampSetting(key, min), min, `${key}: the floor itself`);
      assert.equal(clampSetting(key, max), max, `${key}: the ceiling itself`);
      assert.equal(clampSetting(key, middle), middle, `${key}: a value in range moved`);
      assert.equal(clampSetting(key, clampSetting(key, middle + 1234.5)), clampSetting(key, middle + 1234.5));
    }
  });

  test('every numeric row has a range and every boolean row has none', () => {
    for (const key of SETTING_KEYS) {
      const numeric = ['noteSpeed', 'offsetMs', 'brightness', 'bgmVolume', 'sfxVolume'].includes(key);
      assert.equal(RANGES[key] !== null, numeric, `${key}: range presence is wrong`);
      assert.equal(stepFor(key) !== null, numeric, `${key}: step presence is wrong`);
    }
  });

  test('the volume rows move by 1, the brightness row by 10, so a drag lands on a whole number', () => {
    assert.equal(stepFor('bgmVolume'), 1);
    assert.equal(stepFor('sfxVolume'), 1);
    assert.equal(BRIGHTNESS_STEP, 10);
    assert.equal(clampSetting('bgmVolume', 62.4), 62);
    assert.equal(clampSetting('brightness', 54), 50);
    assert.equal(clampSetting('brightness', 56), 60);
  });
});

/* -------------------------------------------------------------------------- */
/* The step arithmetic                                                        */
/* -------------------------------------------------------------------------- */

describe('the 0.1 step arithmetic', () => {
  test('the naive accumulation really does drift — this is why roundToStep exists', () => {
    let naive = 1;
    for (let step = 0; step < 30; step += 1) naive += 0.1;
    // If this ever becomes exactly 4 the rounding below is unnecessary, and the test says so
    // rather than quietly passing for the wrong reason.
    assert.notEqual(naive, 4, 'float addition no longer drifts; roundToStep is now belt and braces');
    assert.ok(Math.abs(naive - 4) < 1e-9, `the naive total drifted too far: ${naive}`);
  });

  test('1.0 stepped +0.1 thirty times is exactly 4.0', () => {
    let settings: Settings = initialSettings();
    assert.equal(settings.noteSpeed, 11);

    // Wind down to 1.0 first, through the same setter the Stepper uses, so the walk is real.
    for (let step = 0; step < 100; step += 1) {
      settings = { ...settings, noteSpeed: bumpSetting(settings, 'noteSpeed', -1) };
    }
    assert.equal(settings.noteSpeed, NOTE_SPEED_MIN, 'the minus stepper did not reach the floor');

    for (let step = 0; step < 30; step += 1) {
      settings = { ...settings, noteSpeed: bumpSetting(settings, 'noteSpeed', 1) };
    }
    assert.equal(settings.noteSpeed, 4, `thirty +0.1s from 1.0 gave ${settings.noteSpeed}`);
    // And the display is the value, not a trimmed version of it.
    assert.equal(String(settings.noteSpeed), '4');
  });

  test('no numeric value’s String() carries more decimals than its step', () => {
    for (const [key, min, max] of [
      ['noteSpeed', NOTE_SPEED_MIN, NOTE_SPEED_MAX],
      ['offsetMs', OFFSET_MIN_MS, OFFSET_MAX_MS],
    ] as const) {
      const step = stepFor(key);
      assert.ok(step !== null);
      const places = decimalsOf(step);

      // A walk from the floor past the ceiling, checking every stop — the accumulated case is
      // covered above; this covers every individual value the row can hold.
      for (let step_ = 0; step_ < 400; step_ += 1) {
        const value = clampSetting(key, min + step_ * step);
        const decimals = String(value).includes('.') ? String(value).split('.')[1].length : 0;
        assert.ok(
          decimals <= places,
          `${key} at ${value}: ${decimals} decimals, step allows ${places}`,
        );
        assert.ok(value <= max, `${key} escaped its ceiling at ${value}`);
      }
    }
  });

  test('roundToStep rounds to the nearest step, and normalises -0', () => {
    assert.equal(roundToStep(1.04, 0.1), 1);
    assert.equal(roundToStep(1.05, 0.1), 1.1);
    assert.equal(roundToStep(11, 0.1), 11);
    assert.equal(roundToStep(-0.1, 0.1), -0.1);
    // `-0` prints as `-0.0` in a value box; `+ 0` folds it.
    assert.ok(Object.is(roundToStep(-0.04, 0.1) + 0, 0), 'a rounded -0 leaked through');
    assert.equal(roundToStep(54, 10), 50);
    assert.equal(roundToStep(55, 10), 60);
  });

  test('decimalsOf reads a plain decimal and refuses an exponent', () => {
    assert.equal(decimalsOf(0.1), 1);
    assert.equal(decimalsOf(0.25), 2);
    assert.equal(decimalsOf(1), 0);
    assert.equal(decimalsOf(10), 0);
    assert.throws(() => decimalsOf(1e-7), /not a plain decimal/);
  });

  test('the offset row holds ±100.0 and displays one decimal, with a bare zero', () => {
    assert.equal(clampSetting('offsetMs', 12.34), 12.3);
    assert.equal(clampSetting('offsetMs', 12.36), 12.4);
    assert.equal(clampSetting('offsetMs', -1000), -100);
    assert.equal(formatSetting('offsetMs', 0), '0');
    assert.equal(formatSetting('offsetMs', -12.4), '-12.4');
    assert.equal(formatSetting('offsetMs', 100), '100.0');
  });
});

/* -------------------------------------------------------------------------- */
/* bumpSetting and formatSetting                                              */
/* -------------------------------------------------------------------------- */

describe('bumpSetting', () => {
  test('moves one step of the row’s own size, and stops at both ends', () => {
    let settings = initialSettings();

    const down = bumpSetting(settings, 'noteSpeed', -1);
    assert.equal(down, 10.9);

    // From the floor, a further decrement is the floor exactly — not 0.9999999999999999.
    for (let step = 0; step < 200; step += 1) {
      settings = { ...settings, noteSpeed: bumpSetting(settings, 'noteSpeed', -1) };
    }
    assert.equal(settings.noteSpeed, NOTE_SPEED_MIN);

    const up = bumpSetting(initialSettings(), 'brightness', 1);
    assert.equal(up, 60);
    assert.equal(bumpSetting({ ...initialSettings(), brightness: BRIGHTNESS_MAX }, 'brightness', 1), 100);
  });

  test('refuses a boolean row, which has no step', () => {
    assert.throws(
      () => bumpSetting(initialSettings(), 'tapSounds' as NumericSettingKey, 1),
      /not a numeric setting/,
    );
  });
});

describe('formatSetting', () => {
  test('renders every row the way the wireframe draws it', () => {
    assert.equal(formatSetting('noteSpeed', 11), '11.0');
    assert.equal(formatSetting('noteSpeed', 9.5), '9.5');
    assert.equal(formatSetting('brightness', 50), '50');
    assert.equal(formatSetting('bgmVolume', 75), '75');
    assert.equal(formatSetting('sfxVolume', 73), '73');
    assert.equal(formatSetting('tapSounds', true), 'On');
    assert.equal(formatSetting('tapSounds', false), 'Off');
    assert.equal(formatSetting('mascot', true), 'On');
    assert.equal(formatSetting('haptics', false), 'Off');
  });

  test('the note-speed row always has one decimal, so its box cannot change width', () => {
    for (const value of [1, 1.1, 9.5, 10, 20]) {
      assert.match(formatSetting('noteSpeed', value), /^\d+\.\d$/, `noteSpeed ${value}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The brightness default, held equal by reading a file that cannot be imported */
/* -------------------------------------------------------------------------- */

describe('BRIGHTNESS_DEFAULT', () => {
  test('equals @/render/Playfield#BACKGROUND_BRIGHTNESS_DEFAULT', () => {
    // `Playfield.tsx` imports `@shopify/react-native-skia` at module scope, so this file cannot
    // import it — a Node test would fail to *load*. Phase 4 hit the same wall with
    // `PLAYFIELD_STROKE_PX` and moved the constant to `@/render/layout`; this milestone does not own
    // that file, so the equality is asserted against the source instead. Milestone 11 wires the real
    // consumer and should move the constant.
    const source = readFileSync(new URL('../render/Playfield.tsx', import.meta.url), 'utf8');
    const match = /export const BACKGROUND_BRIGHTNESS_DEFAULT = (-?[\d.]+);/.exec(source);

    assert.ok(match !== null, 'Playfield.tsx no longer exports BACKGROUND_BRIGHTNESS_DEFAULT');
    assert.equal(Number(match[1]), BRIGHTNESS_DEFAULT, 'the two brightness defaults have drifted');
    assert.equal(BRIGHTNESS_DEFAULT, 50);
  });

  test('settings.ts does not import Skia or React Native', () => {
    const source = readFileSync(new URL('./settings.ts', import.meta.url), 'utf8');
    const specifiers = Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).map(
      match => match[1],
    );
    for (const specifier of specifiers) {
      assert.ok(
        !/react-native|@shopify\/react-native-skia|expo-|\.\.\/render\//.test(specifier),
        `settings.ts imports ${specifier}; it must stay loadable by node --test`,
      );
    }
  });
});
