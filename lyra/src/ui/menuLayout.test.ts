/**
 * The wireframe audit — phase 6, milestone 1.
 *
 * This file is the phase's strongest headless artifact: it proves that every number in
 * `menuLayout.ts` is the number in the committed wireframe file, in **four directions**, because
 * any one of the four alone is a claim that a table can satisfy while being wrong.
 *
 * | Direction | What it catches |
 * |---|---|
 * | (a) every table key's rect deep-equals the spec's | a mistyped or drifted number |
 * | (b) every spec element a key names actually exists      | a key invented from memory |
 * | (c) every spec rect is in the table or exempted          | an **omission**, which (a) cannot see |
 * | (d) every `layout.*_bounds_pct` repeats an element, or is a group key | a duplicated rect with two owners |
 *
 * Direction (c) is the load-bearing one. A table that forgot a rect agrees with itself perfectly, so
 * walking the *table* can never notice; only walking the *spec* can. That is why (c) must not be
 * relaxed into "spot-check the obvious ones".
 *
 * # Why `readFileSync` and not a JSON `import`
 *
 * The same reason `chart.test.ts` gives: this is about the **committed file**, read
 * cwd-independently through `new URL(…, import.meta.url)`. A JSON `import` would test a bundler's
 * resolution and typing instead of the artifact.
 *
 * # One pure comparison function, two callers
 *
 * `auditScreen` takes a screen id, a parsed spec and a table and returns findings; it imports
 * nothing and reads no file. The first caller runs it over the nine real spec/table pairs. The
 * second runs it over **synthetic corrupted inputs** and asserts each corruption is refused — the
 * in-test equivalent of `check-palette-sync.mjs`'s `--self-test`, and what turns "the test would
 * catch a typo" from a claim into a proof. A green audit nobody has seen fail is a green audit that
 * might be comparing nothing.
 *
 * # Strict equality, not `assertClose`
 *
 * `21.5`, `2.3`, `40.5` and `74.5` are the values a hand transcription is most likely to nudge, and
 * they parse to the same double from a JSON literal and from a TS literal. A tolerance would hide
 * exactly the slip this test exists to catch, so every comparison is exact.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import {
  MENU_SCREENS,
  NOT_LAID_OUT,
  type MenuLayout,
  type MenuScreenId,
} from '@/ui/menuLayout';

/* -------------------------------------------------------------------------- */
/* The spec shape this audit needs, validated before it is trusted            */
/* -------------------------------------------------------------------------- */

type SpecPct = { x: number; y: number; w: number; h: number };

type SpecElement = {
  id: string;
  bounds_pct?: SpecPct;
  value_box_bounds_pct?: SpecPct;
  track_bounds_pct?: SpecPct;
  stepper?: { increment?: { bounds_pct?: SpecPct }; decrement?: { bounds_pct?: SpecPct } };
  scale_labels?: { text?: string; bounds_pct?: SpecPct }[];
  items?: { id?: string; bounds_pct?: SpecPct }[];
};

type Spec = {
  wireframe_id: string;
  elements: SpecElement[];
  layout?: Record<string, unknown>;
};

/**
 * Read one spec, and **validate the shape the audit relies on before asserting anything about it**.
 *
 * Without this, a spec-schema change would surface as `undefined` compared against a rect — a
 * failure whose message names neither the field nor the file. The check names both.
 */
function readSpec(specFile: string): Spec {
  const url = new URL(`../../../wireframes/${specFile}`, import.meta.url);
  const parsed: unknown = JSON.parse(readFileSync(url, 'utf8'));

  if (parsed === null || typeof parsed !== 'object') {
    throw new Error(`${specFile}: the file is not a JSON object`);
  }
  const spec = parsed as Record<string, unknown>;

  if (typeof spec.wireframe_id !== 'string') {
    throw new Error(`${specFile}: no string wireframe_id`);
  }
  if (!Array.isArray(spec.elements)) {
    throw new Error(`${specFile}: no elements[] array`);
  }
  spec.elements.forEach((element, index) => {
    const candidate = element as Record<string, unknown>;
    if (candidate === null || typeof candidate !== 'object') {
      throw new Error(`${specFile}: elements[${index}] is not an object`);
    }
    if (typeof candidate.id !== 'string' || candidate.id.length === 0) {
      throw new Error(`${specFile}: elements[${index}] has no string id`);
    }
    for (const [field, value] of Object.entries(candidate)) {
      if (field !== 'bounds_pct' && field !== 'value_box_bounds_pct' && field !== 'track_bounds_pct') {
        continue;
      }
      assertPctShape(value, `${specFile}#${String(candidate.id)}.${field}`);
    }
  });

  return parsed as Spec;
}

/** A `bounds_pct` must be four finite numbers, or the audit would compare `undefined` happily. */
function assertPctShape(value: unknown, where: string): asserts value is SpecPct {
  if (value === null || typeof value !== 'object') {
    throw new Error(`${where}: expected a {x,y,w,h} object, got ${JSON.stringify(value)}`);
  }
  const pct = value as Record<string, unknown>;
  for (const field of ['x', 'y', 'w', 'h'] as const) {
    if (typeof pct[field] !== 'number' || !Number.isFinite(pct[field])) {
      throw new Error(`${where}: ${field} is ${JSON.stringify(pct[field])}, not a finite number`);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* The key derivation — the one rule, implemented a second time on purpose    */
/* -------------------------------------------------------------------------- */

/**
 * The wireframe element id → the table key, exactly as `menuLayout.ts#How a key is derived` states.
 *
 * Deliberately re-implemented from the spec here rather than imported from the table's own
 * construction: the point of the completeness walk is that the *test* derives the key a spec rect
 * must occupy, so "the table agrees with itself" is not what is being measured.
 */
function camelCase(id: string): string {
  return id
    .split('_')
    .map((part, index) => (index === 0 || part.length === 0 ? part : part[0].toUpperCase() + part.slice(1)))
    .join('');
}

/** One spec rect the audit expects to find a key for. */
type ExpectedRect = {
  /** The table key this rect must occupy. */
  key: string
  /** Where it came from, for the failure message. */
  source: string;
  pct: SpecPct;
  /**
   * Whether the rect comes from a wireframe **element** (as opposed to one of its nested fields).
   * Direction (c) walks these to decide whether an id needs an exemption, and only an element's own
   * `bounds_pct` is the unit an exemption list item names.
   */
  fromElementBounds: boolean;
};

/**
 * Every rect in a spec that this project's rule says belongs in the table.
 *
 * Walks `elements[]` and the six nested rect fields the rule names. Nothing here looks at the table,
 * which is the whole point: this list is derived from the file alone.
 */
function expectedRects(spec: Spec): ExpectedRect[] {
  const expected: ExpectedRect[] = [];

  for (const element of spec.elements) {
    const base = camelCase(element.id);
    const id = element.id;

    if (element.bounds_pct !== undefined) {
      expected.push({
        key: base,
        source: `elements.${id}.bounds_pct`,
        pct: element.bounds_pct,
        fromElementBounds: true,
      });
    }
    if (element.value_box_bounds_pct !== undefined) {
      expected.push({
        key: `${base}ValueBox`,
        source: `elements.${id}.value_box_bounds_pct`,
        pct: element.value_box_bounds_pct,
        fromElementBounds: false,
      });
    }
    if (element.stepper?.increment?.bounds_pct !== undefined) {
      expected.push({
        key: `${base}Increment`,
        source: `elements.${id}.stepper.increment.bounds_pct`,
        pct: element.stepper.increment.bounds_pct,
        fromElementBounds: false,
      });
    }
    if (element.stepper?.decrement?.bounds_pct !== undefined) {
      expected.push({
        key: `${base}Decrement`,
        source: `elements.${id}.stepper.decrement.bounds_pct`,
        pct: element.stepper.decrement.bounds_pct,
        fromElementBounds: false,
      });
    }
    if (element.track_bounds_pct !== undefined) {
      expected.push({
        key: `${base}Track`,
        source: `elements.${id}.track_bounds_pct`,
        pct: element.track_bounds_pct,
        fromElementBounds: false,
      });
    }
    element.scale_labels?.forEach((label, index) => {
      if (label.bounds_pct === undefined) return;
      expected.push({
        key: `${base}ScaleLabel${index}`,
        source: `elements.${id}.scale_labels[${index}].bounds_pct`,
        pct: label.bounds_pct,
        fromElementBounds: false,
      });
    });
    for (const item of element.items ?? []) {
      if (item.bounds_pct === undefined) continue;
      if (typeof item.id !== 'string' || item.id.length === 0) {
        throw new Error(
          `elements.${id}.items: a nested rect has no id, so the key rule has nothing to derive`,
        );
      }
      expected.push({
        key: camelCase(item.id),
        source: `elements.${id}.items[${item.id}].bounds_pct`,
        pct: item.bounds_pct,
        fromElementBounds: true,
      });
    }
  }

  return expected;
}

/**
 * The `layout.*_bounds_pct` rects, classified.
 *
 * Direction (d): each one is either **identical to an element's own rect** — in which case the table
 * must not carry a second copy, because two keys for one rectangle is two chances to drift — or it is
 * genuinely new information, in which case the table must carry it as `<camel(stem)>Group`.
 */
function layoutGroups(spec: Spec): { duplicates: { stem: string; pct: SpecPct }[]; unique: ExpectedRect[] } {
  const duplicates: { stem: string; pct: SpecPct }[] = [];
  const unique: ExpectedRect[] = [];

  const elementIds = new Set(spec.elements.map(element => element.id));
  const elementRects = spec.elements
    .filter(element => element.bounds_pct !== undefined)
    .map(element => element.bounds_pct as SpecPct);

  for (const [field, value] of Object.entries(spec.layout ?? {})) {
    if (!field.endsWith('_bounds_pct')) continue;
    assertPctShape(value, `layout.${field}`);

    const stem = field.slice(0, -'_bounds_pct'.length);
    // A `layout` rect whose stem names an element is redundant by construction; one that does not
    // is only redundant if its numbers happen to equal some element's rect.
    const repeatsAnElement =
      elementIds.has(stem) || elementRects.some(rect => rectsEqual(rect, value));

    if (repeatsAnElement) {
      duplicates.push({ stem, pct: value });
    } else {
      unique.push({
        key: `${camelCase(stem)}Group`,
        source: `layout.${field}`,
        pct: value,
        fromElementBounds: false,
      });
    }
  }

  return { duplicates, unique };
}

/** Exact rect equality — four numbers, no tolerance. */
function rectsEqual(a: SpecPct, b: SpecPct): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** Render a rect for a failure message, so a finding shows both values without a reader guessing. */
function fmt(pct: SpecPct | undefined): string {
  if (pct === undefined) return '<missing>';
  return `{x:${pct.x}, y:${pct.y}, w:${pct.w}, h:${pct.h}}`;
}

/* -------------------------------------------------------------------------- */
/* The audit                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Every disagreement between one screen's table and its spec. Empty means the table is the file.
 *
 * Pure: it takes an already-parsed spec and a table, so the self-test can drive it with corrupted
 * copies of both. Each finding names the screen, the element and both values — a failure that says
 * "reached 5 expectations" without naming the rect sends the next reader to the wrong file.
 */
export function auditScreen(
  screen: MenuScreenId,
  spec: Spec,
  table: MenuLayout,
  exempt: Readonly<Record<string, string>> = {},
): string[] {
  const findings: string[] = [];
  const expected = expectedRects(spec);
  const { duplicates, unique } = layoutGroups(spec);
  const allExpected = [...expected, ...unique];

  /* (a) every key's rect equals the spec's. */
  for (const rect of allExpected) {
    const actual = table[rect.key];
    if (actual === undefined) {
      // Reported by (c) as an omission; reporting it twice for one mistake would bury the cause.
      continue;
    }
    if (!rectsEqual(actual, rect.pct)) {
      findings.push(
        `${screen}: ${rect.key} (${rect.source}) is ${fmt(actual)} in menuLayout.ts, ${fmt(rect.pct)} in the wireframe`,
      );
    }
  }

  /* (b) every key the table carries has a source in the spec. */
  const known = new Set(allExpected.map(rect => rect.key));
  for (const key of Object.keys(table)) {
    if (!known.has(key)) {
      findings.push(
        `${screen}: ${key} is in menuLayout.ts but no rect in the wireframe derives that key`,
      );
    }
  }

  /* (c) every spec rect is in the table, or exempted with a reason. */
  for (const rect of allExpected) {
    if (table[rect.key] !== undefined) continue;
    const exemption = exempt[rect.key];
    if (exemption === undefined) {
      findings.push(
        `${screen}: ${rect.key} (${rect.source}) ${fmt(rect.pct)} is laid out by the wireframe but absent from menuLayout.ts and from NOT_LAID_OUT`,
      );
    } else if (exemption.trim().length === 0) {
      findings.push(
        `${screen}: ${rect.key} is exempted in NOT_LAID_OUT with an empty reason — an exemption must say why`,
      );
    }
  }

  /* (c, strict) an exemption for a rect the spec does not lay out is a stale exemption. */
  for (const key of Object.keys(exempt)) {
    if (!known.has(key)) {
      findings.push(
        `${screen}: NOT_LAID_OUT exempts ${key}, which is not a rect this wireframe lays out`,
      );
    }
  }

  /* (d) every layout.*_bounds_pct duplicates an element rect, or is carried as a group key. */
  for (const duplicate of duplicates) {
    const extra = `${camelCase(duplicate.stem)}Group`;
    if (table[extra] !== undefined) {
      findings.push(
        `${screen}: layout.${duplicate.stem}_bounds_pct repeats an element's own rect, so ${extra} is a second owner for one rectangle`,
      );
    }
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/* The real pairs                                                             */
/* -------------------------------------------------------------------------- */

const REAL_SCREENS = Object.keys(MENU_SCREENS) as MenuScreenId[];

describe('menuLayout: every rect is the wireframe’s', () => {
  for (const screen of REAL_SCREENS) {
    test(`${screen} — ${MENU_SCREENS[screen].specFile}`, () => {
      const spec = readSpec(MENU_SCREENS[screen].specFile);
      const findings = auditScreen(screen, spec, MENU_SCREENS[screen].layout, NOT_LAID_OUT[screen]);
      assert.deepEqual(findings, [], `\n${findings.join('\n')}`);
    });
  }

  test('the nine tables cover every rect the nine specs lay out', () => {
    // A count assertion, deliberately coarse: it is the one line that would notice a spec growing
    // an element *and* the audit's walker failing to see it. The number is computed here rather than
    // written as a magic constant so the two cannot disagree — and 117 is 132 `bounds_pct` fields
    // (113 element-level rects plus 19 `layout.*_bounds_pct` fields) minus the 15 that are a
    // `layout.*` restatement of an element's own rect, which the table deliberately keeps a single
    // owner for. Of those 15, 13 are in the seven phase-6 specs and 2 in Results and Rewards.
    let total = 0;
    for (const screen of REAL_SCREENS) {
      const spec = readSpec(MENU_SCREENS[screen].specFile);
      total += expectedRects(spec).length + layoutGroups(spec).unique.length;
    }
    assert.equal(
      total,
      117,
      'the nine specs lay out 117 rects by the key rule; a change here means a spec moved and the table must follow',
    );
  });

  test('every table is keyed by rects the wireframes actually carry', () => {
    // The converse of the count above, and the reason both exist: 117 on each side plus (a) and (b)
    // per screen is what makes "same size" and "same contents" two separate statements.
    let keys = 0;
    for (const screen of REAL_SCREENS) keys += Object.keys(MENU_SCREENS[screen].layout).length;
    assert.equal(keys, 117);
  });

  test('no screen ships an exemption', () => {
    // An exemption is a rect a screen then places by hand. Today there are none, and a later
    // milestone that adds one has to think about it because this test goes red.
    for (const screen of REAL_SCREENS) {
      assert.deepEqual(
        Object.keys(NOT_LAID_OUT[screen]),
        [],
        `${screen} exempts rects: ${JSON.stringify(NOT_LAID_OUT[screen])}`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The self-test — the audit’s own verdict is checkable                       */
/* -------------------------------------------------------------------------- */

/**
 * Deep copy a table so a perturbation cannot leak into the next case.
 *
 * Built from the committed table rather than from a fixture for the reason `check-palette-sync.mjs`
 * gives: a self-test between two fabricated objects proves the function runs, not that it would
 * catch a real slip.
 */
function cloneTable(table: MenuLayout): Record<string, SpecPct> {
  return Object.fromEntries(Object.entries(table).map(([key, pct]) => [key, { ...pct }]));
}

describe('menuLayout: the audit refuses a broken table', () => {
  const screen: MenuScreenId = 'settings';
  const spec = readSpec(MENU_SCREENS[screen].specFile);
  const realTable = MENU_SCREENS[screen].layout;

  test('the unperturbed table passes', () => {
    // Without this, "everything is refused" would read as a working gate while a green run was
    // impossible.
    assert.deepEqual(auditScreen(screen, spec, realTable), []);
  });

  test('a rect perturbed by 0.1 is refused, naming the key and both values', () => {
    const broken = cloneTable(realTable);
    // 24.3 → 24.2 is the mistake this test exists for: a hand transcription of the *decrement*
    // row, which is the one value in the file that is neither symmetric nor round.
    broken.noteSpeedRowDecrement = { ...broken.noteSpeedRowDecrement, y: 24.2 };

    const findings = auditScreen(screen, spec, broken);
    assert.equal(findings.length, 1, findings.join('\n'));
    assert.match(findings[0], /noteSpeedRowDecrement/);
    assert.match(findings[0], /24\.2/);
    assert.match(findings[0], /24\.3/);
  });

  test('a deleted key is refused as an omission, naming the element it belonged to', () => {
    const broken = cloneTable(realTable);
    delete broken.bgmVolumeRowScaleLabel1;

    const findings = auditScreen(screen, spec, broken);
    assert.equal(findings.length, 1, findings.join('\n'));
    assert.match(findings[0], /bgmVolumeRowScaleLabel1/);
    assert.match(findings[0], /elements\.bgm_volume_row\.scale_labels\[1\]/);
  });

  test('a key with no source in the wireframe is refused', () => {
    const broken = cloneTable(realTable);
    broken.favouriteColour = { x: 1, y: 2, w: 3, h: 4 };

    const findings = auditScreen(screen, spec, broken);
    assert.equal(findings.length, 1, findings.join('\n'));
    assert.match(findings[0], /favouriteColour/);
    assert.match(findings[0], /no rect in the wireframe derives that key/);
  });

  test('a second owner for a duplicated layout rect is refused', () => {
    const broken = cloneTable(realTable);
    // `layout.game_settings_bounds_pct` repeats `game_settings_card`'s rect, so a group key for it
    // would be the same rectangle under two names.
    broken.gameSettingsGroup = { x: 24, y: 10, w: 52, h: 36 };

    const findings = auditScreen(screen, spec, broken);
    // Two findings, and both are real: the extra key has no source, and it is a duplicate owner.
    assert.ok(findings.some(finding => /gameSettingsGroup is a second owner/.test(finding)), findings.join('\n'));
  });

  test('an empty exemption reason is refused', () => {
    const broken = cloneTable(realTable);
    delete broken.scrollHint;

    const findings = auditScreen(screen, spec, broken, { scrollHint: '   ' });
    assert.equal(findings.length, 1, findings.join('\n'));
    assert.match(findings[0], /empty reason/);
  });

  test('a well-formed exemption is honoured, not reported as an omission', () => {
    // The mechanism's positive direction: an exemption with a reason silences (c) for that rect and
    // nothing else. Proved here so the empty reason above is distinguishable from "exemptions do not
    // work".
    const broken = cloneTable(realTable);
    delete broken.scrollHint;

    assert.deepEqual(auditScreen(screen, spec, broken, { scrollHint: 'drawn by the scroll view' }), []);
  });

  test('a stale exemption for a rect the spec does not lay out is refused', () => {
    assert.deepEqual(
      auditScreen(screen, spec, realTable, { notARect: 'left over from an older wireframe' }),
      [`${screen}: NOT_LAID_OUT exempts notARect, which is not a rect this wireframe lays out`],
    );
  });
});

/**
 * The same proof for a table added after the audit was written — phase 7, milestone 1.
 *
 * A **sibling** describe rather than more tests in the block above, because that block closes over
 * `const screen = 'settings'`, its spec and its table: a Rewards case written there would audit
 * Settings and pass while proving nothing about Rewards. The locals are the statement of which
 * screen is under test, so they are declared per block rather than shared.
 */
describe('menuLayout: the audit refuses a broken rewards table', () => {
  const screen: MenuScreenId = 'rewards';
  const spec = readSpec(MENU_SCREENS[screen].specFile);
  const realTable = MENU_SCREENS[screen].layout;

  test('the unperturbed table passes', () => {
    // The positive control belongs to *this* table: without it, a typo that broke both the table and
    // the perturbation assertion below would leave "the audit reaches Rewards at all" unproved.
    assert.deepEqual(auditScreen(screen, spec, realTable, NOT_LAID_OUT[screen]), []);
  });

  test('a rect perturbed by 0.1 is refused, naming the key and both values', () => {
    const broken = cloneTable(realTable);
    // 18 → 18.1 on `level_gain_label`: the Rewards spec's two label rects are `{67,18,8,5}` and
    // `{67,28,10,5}` — one column, five points apart, different widths — so a hand transcription
    // that mixed them up, or nudged one by a tenth, is the slip this case exists for.
    broken.levelGainLabel = { ...broken.levelGainLabel, y: 18.1 };

    const findings = auditScreen(screen, spec, broken, NOT_LAID_OUT[screen]);
    assert.equal(findings.length, 1, findings.join('\n'));
    assert.match(findings[0], /levelGainLabel/);
    // Anchored on `y:` so the two values cannot satisfy each other's assertion.
    assert.match(findings[0], /y:18\.1/);
    assert.match(findings[0], /y:18,/);
  });

  test('a deleted key is refused as an omission, naming the element it belonged to', () => {
    const broken = cloneTable(realTable);
    delete broken.missionRows;

    const findings = auditScreen(screen, spec, broken, NOT_LAID_OUT[screen]);
    assert.equal(findings.length, 1, findings.join('\n'));
    assert.match(findings[0], /missionRows/);
    assert.match(findings[0], /elements\.mission_rows\.bounds_pct/);
  });
});
