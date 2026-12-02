/**
 * The glyph fit and the glyph table — the arithmetic half of the "the home icon is not centred"
 * defect.
 *
 * `components/IconButton.tsx` imports React Native and Skia, so `tsx --test` cannot load it. The
 * fit lives in `glyphMetrics.ts` for exactly that reason (`stageMetrics.ts`'s split, one kit
 * lower), and the path table is read as **source text** — the discipline `gameFeedback.test.ts`
 * and `accessibilityAudit.test.ts` already use for facts that only exist inside a `.tsx` file.
 *
 * Two independent claims are made here, and they fail for different mistakes:
 *
 * 1. **The fit centres the glyph on the box it is given.** The transform is
 *    `inset + grid × scale`; this asserts that at grid point 12 the result is exactly half the
 *    content box, at phone sizes and at a border of 0, 1 and 1.5 dp. That is the bug: a `View`
 *    with a border hands its absolute children a content box 2 × border smaller, so a fit against
 *    the border box drew every glyph right and low of the circle's centre.
 * 2. **Every glyph is inside its 24-grid and symmetric about (12, 12).** Centre-of-the-circle is
 *    the fit's job; centre-of-the-grid is the path author's, and `house` failed it (its body ran
 *    to y 20 against a roof starting at 4.5). Measured from the numbers in the table, not from a
 *    comment.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import {
  GLYPH_GRID,
  GLYPH_INSET_FRACTION,
  GLYPH_STROKE_UNITS,
  glyphCentre,
  glyphFit,
  glyphStrokeReach,
  gridPointIn,
} from './glyphMetrics';

/* -------------------------------------------------------------------------- */
/* The source table                                                           */
/* -------------------------------------------------------------------------- */

const SOURCE = readFileSync(new URL('./components/IconButton.tsx', import.meta.url), 'utf8');

/** The text between a marker and the first `};` after it, so a grep cannot match the whole file. */
function blockOf(source: string, marker: string): string {
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `could not find ${JSON.stringify(marker)}; the scan is looking at the wrong text`);
  const end = source.indexOf('};', start);
  assert.notEqual(end, -1, `${JSON.stringify(marker)} has no closing \`};\``);
  return source.slice(start, end);
}

/** Every entry of `GLYPH_PATHS`, keyed by its glyph name. */
function pathTable(): Map<string, string> {
  const body = blockOf(SOURCE, 'const GLYPH_PATHS');
  const entries = new Map<string, string>();
  const pattern = /'?([a-z-]+)'?:\s*'([^']+)'/g;
  for (const match of body.matchAll(pattern)) {
    const [, name, path] = match;
    assert.ok(name !== undefined && path !== undefined, `unparseable GLYPH_PATHS row: ${match[0]}`);
    entries.set(name, path);
  }
  return entries;
}

/** The names in `GLYPH_NAMES`, in order. */
function glyphNames(): string[] {
  const marker = 'export const GLYPH_NAMES = [';
  const start = SOURCE.indexOf(marker);
  assert.notEqual(start, -1, 'could not find GLYPH_NAMES; the scan is looking at the wrong text');
  const end = SOURCE.indexOf('] as const;', start);
  assert.notEqual(end, -1, 'GLYPH_NAMES has no closing `] as const;`');
  // Sliced to the array's own brackets, not to the next `};`: the comment below the tuple names
  // two glyphs, and a looser slice would count them twice.
  const body = SOURCE.slice(start + marker.length, end);
  const names = [...body.matchAll(/'([a-z-]+)'/g)].map(match => {
    const [, name] = match;
    assert.ok(name !== undefined, `unparseable GLYPH_NAMES row: ${match[0]}`);
    return name;
  });
  assert.ok(names.length > 0, 'GLYPH_NAMES parsed as empty');
  return names;
}

/** One point of a path, in grid units. */
type Point = { x: number; y: number };

/**
 * The points a path's numbers visit, in grid units.
 *
 * A deliberately small SVG reader: `M L H V C S A Z` in absolute and relative forms, which is the
 * whole vocabulary the table uses. For the arc command it takes only the **end point** and skips
 * the radius/rotation/flag arguments — those are not coordinates, and the glyphs that use an arc
 * for their outline (`coin`) state their extent in the end points anyway. Control points are
 * included: they are coordinates, and a control point outside the grid is a drawing outside the
 * grid even when the curve stays inside.
 */
function pointsOf(path: string): Point[] {
  const tokens = [...path.matchAll(/[MmLlHhVvCcSsAaZz]|-?\d*\.?\d+/g)].map(match => match[0]);
  const points: Point[] = [];

  let cursor: Point = { x: 0, y: 0 };
  let command = 'M';
  let index = 0;

  const numberOf = (): number => {
    const token = tokens[index];
    index += 1;
    assert.ok(token !== undefined, `path ran out of arguments: ${path}`);
    const value = Number(token);
    assert.ok(Number.isFinite(value), `path holds a non-number argument ${JSON.stringify(token)}: ${path}`);
    return value;
  };
  const push = (x: number, y: number): void => {
    cursor = { x, y };
    points.push(cursor);
  };

  while (index < tokens.length) {
    const token = tokens[index];
    assert.ok(token !== undefined, 'unreachable');

    if (/[A-Za-z]/.test(token)) {
      command = token;
      index += 1;
      if (command === 'Z' || command === 'z') {
        continue;
      }
    }

    const relative = command === command.toLowerCase();
    const origin = relative ? cursor : { x: 0, y: 0 };
    const kind = command.toUpperCase();

    switch (kind) {
      case 'M':
        push(origin.x + numberOf(), origin.y + numberOf());
        // A second coordinate pair after `M` is an implicit line, per the SVG grammar.
        command = relative ? 'l' : 'L';
        break;
      case 'L':
        push(origin.x + numberOf(), origin.y + numberOf());
        break;
      case 'H':
        push(origin.x + numberOf(), cursor.y);
        break;
      case 'V':
        push(cursor.x, origin.y + numberOf());
        break;
      case 'C':
        push(origin.x + numberOf(), origin.y + numberOf());
        push(origin.x + numberOf(), origin.y + numberOf());
        push(origin.x + numberOf(), origin.y + numberOf());
        break;
      case 'S':
        push(origin.x + numberOf(), origin.y + numberOf());
        push(origin.x + numberOf(), origin.y + numberOf());
        break;
      case 'A':
        // rx, ry, x-axis-rotation, large-arc-flag, sweep-flag are not coordinates.
        numberOf();
        numberOf();
        numberOf();
        numberOf();
        numberOf();
        push(origin.x + numberOf(), origin.y + numberOf());
        break;
      default:
        assert.fail(`unsupported path command ${JSON.stringify(command)} in ${path}`);
    }
  }

  return points;
}

/** The extents of a path's coordinates, in grid units. */
function extentsOf(path: string): { minX: number; maxX: number; minY: number; maxY: number } {
  const points = pointsOf(path);
  assert.ok(points.length > 0, `path visits no point: ${path}`);
  return {
    minX: Math.min(...points.map(point => point.x)),
    maxX: Math.max(...points.map(point => point.x)),
    minY: Math.min(...points.map(point => point.y)),
    maxY: Math.max(...points.map(point => point.y)),
  };
}

/** The centre of a path's extents, in grid units. */
function centreOf(path: string): Point {
  const extents = extentsOf(path);
  return {
    x: (extents.minX + extents.maxX) / 2,
    y: (extents.minY + extents.maxY) / 2,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. The fit                                                                 */
/* -------------------------------------------------------------------------- */

describe('the glyph fit centres a glyph in the box it is drawn into', () => {
  test('the grid centre lands exactly on the content box centre', () => {
    // The reported defect in one assertion: this is what `0.5 × side` has to equal, and the
    // border-box version missed it by exactly `borderWidth`.
    for (const side of [12, 24, 40, 73.5, 104]) {
      for (const borderWidth of [0, 1, 1.5]) {
        const fit = glyphFit(side, borderWidth);
        const centre = glyphCentre(fit);
        assert.ok(
          Math.abs(centre.x - fit.inner / 2) < 1e-9 && Math.abs(centre.y - fit.inner / 2) < 1e-9,
          `side ${side}, border ${borderWidth}: glyph centre ${centre.x} is not ${fit.inner / 2}`,
        );
      }
    }
  });

  test('the border is subtracted twice, because it is on all four sides', () => {
    assert.equal(glyphFit(40, 1.5).inner, 37);
    assert.equal(glyphFit(40, 0).inner, 40);
    // A zero or negative box is a first frame with no measurement, not a negative canvas.
    assert.equal(glyphFit(0, 1.5).inner, 0);
    assert.equal(glyphFit(2, 4).inner, 0);
  });

  test('the inset is a fraction of the content box, so a glyph scales with its button', () => {
    for (const side of [20, 40, 80]) {
      const fit = glyphFit(side, 0);
      assert.ok(Math.abs(fit.inset - side * GLYPH_INSET_FRACTION) < 1e-9, `inset on ${side}`);
    }
  });

  test('a full-grid path keeps its stroke inside the content box at every size', () => {
    // The clearance claim: a path that used the whole grid would still be drawn inside the circle.
    for (const side of [12, 24, 40, 73.5, 104]) {
      for (const borderWidth of [0, 1.5]) {
        const fit = glyphFit(side, borderWidth);
        const reach = gridPointIn(fit, GLYPH_GRID) + glyphStrokeReach(fit);
        assert.ok(
          reach <= fit.inner + 1e-9,
          `side ${side}, border ${borderWidth}: the stroke reaches ${reach} of ${fit.inner}`,
        );
      }
    }
  });

  test('the stroke reach is half a stroke, scaled', () => {
    const fit = glyphFit(48, 0);
    assert.ok(Math.abs(glyphStrokeReach(fit) - (GLYPH_STROKE_UNITS / 2) * fit.scale) < 1e-12);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The table                                                               */
/* -------------------------------------------------------------------------- */

describe('every glyph is drawn to the same grid', () => {
  const names = glyphNames();
  const table = pathTable();

  test('the table has a path for every name and no extras', () => {
    assert.ok(names.length >= 8, `GLYPH_NAMES parsed as ${names.length} names; the scan is wrong`);
    assert.deepEqual([...table.keys()].sort(), [...names].sort());
  });

  test('every path is inside the 24-grid, with room for its own stroke', () => {
    for (const [name, path] of table) {
      const extents = extentsOf(path);
      for (const [axis, min, max] of [
        ['x', extents.minX, extents.maxX],
        ['y', extents.minY, extents.maxY],
      ] as const) {
        assert.ok(
          min >= GLYPH_STROKE_UNITS / 2 - 1e-9 && max <= GLYPH_GRID - GLYPH_STROKE_UNITS / 2 + 1e-9,
          `${name} spans ${axis} ${min}…${max}; the stroke would leave the 24-grid`,
        );
      }
    }
  });

  test('every glyph is centred on the grid, which is the other half of the report', () => {
    // Tolerance is half a path unit: the table is authored by hand, and the claim is "drawn
    // around 12", not "arithmetically exact to six places". `house` was 0.25 units low before
    // this pass, which is inside this tolerance — the visible defect was the border, above — but
    // the fix also took the bias out, and a path that drifts by a whole unit still fails.
    for (const [name, path] of table) {
      const centre = centreOf(path);
      assert.ok(
        Math.abs(centre.x - GLYPH_GRID / 2) <= 0.5,
        `${name} is centred at x ${centre.x}, not ${GLYPH_GRID / 2}`,
      );
      assert.ok(
        Math.abs(centre.y - GLYPH_GRID / 2) <= 0.5,
        `${name} is centred at y ${centre.y}, not ${GLYPH_GRID / 2}`,
      );
    }
  });

  test('the two chevrons are mirror images, so a pair of arrows reads as a pair', () => {
    const left = table.get('chevron-left');
    const right = table.get('chevron-right');
    assert.ok(left !== undefined && right !== undefined, 'a chevron is missing');

    // Mirror every point about x = 12 and compare the two point sets. Comparing raw path strings
    // would pin one spelling; comparing the drawings pins the claim that matters.
    const asSet = (points: Point[]): string[] =>
      points.map(point => `${point.x},${point.y}`).sort();
    const mirrored = asSet(pointsOf(left).map(point => ({ x: 24 - point.x, y: point.y })));
    assert.deepEqual(asSet(pointsOf(right)), mirrored, 'chevron-right is not chevron-left mirrored');
  });
});
