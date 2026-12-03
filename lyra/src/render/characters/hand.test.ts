/**
 * The mascot's raised hands — phase 9's polish pass, and the two gestures that read wrong.
 *
 * The mascot draws two gestures: a wave at Home and a thumbs-up at Results. Both were drawn as
 * a bare ball plus straight `strokeWidth` digits, and both said the wrong thing. The thumbs-up
 * was a smooth-edged ball with one long thin digit standing straight up out of it — the
 * middle-finger pictogram — and the idle hand was two equal sticks splayed 80° out of a ball,
 * which is a peace sign. At Results the whole hand is about 13 dp across (`characterFit` puts
 * the 384 × 530 box into a 19 % × 40 % slot at `0.294`), so neither reading is recoverable
 * from a careful look: the arrangement of digits *is* the gesture, and it was wrong.
 *
 * # What is asserted, and why these things rather than coordinates
 *
 * Every assertion below is a property that was measurably false of the old art and is
 * measurably true of the new art. None of them pins a coordinate: phase 9 tunes the drawing
 * against a device, and a test that demanded `FIST_CENTRE` be `(78, 115)` would fail the
 * tuning pass for doing its job — the same line `pose.test.ts` draws for the motion.
 *
 * - **splay** — no two digits of one hand may be more than 35° apart. 80.5° was the V-sign.
 * - **knuckles** — the thumbs-up's fist must have three cusps on its edge. A smooth arc has
 *   none, and "a smooth ball with one digit out of it" is exactly the obscene gesture.
 * - **digit axis** — every digit sits 15°–45° off the forearm's own direction. Less than 15°
 *   is a spike continuing the arm; more than 45° is a digit standing straight out of a mass.
 * - **thumb proportions** — under 0.7 fist-widths long, 0.3–0.45 wide. Long and thin is a
 *   finger; short and fat is a thumb.
 * - **outline** — at least 3.4 design px on every part, which is at least 1 dp at Results'
 *   0.294. The old hand had no outline at all, so its digits were flat skin on flat skin and
 *   anti-aliased into the fist below the size at which anything can be drawn.
 * - **box and head clearance** — no ink outside the 384 × 530 box, and none inside the head or
 *   hair's own silhouette, at any point in the wave or the sway. The head is painted *after*
 *   the arm, so ink that enters it is silently eaten rather than merely overlapping.
 *
 * # What is deliberately not asserted
 *
 * Whether it *looks* right. `hand.test.ts` can forbid each failure that was measured, and it
 * cannot assert "this reads as a thumbs-up" — that judgement is a person's, at real size, which
 * is why `scripts/hand-contact-sheet.mjs` exists and why `docs/device-testing.md` §13.10 asks
 * for the observation on a phone.
 *
 * # Two scanning idioms, borrowed
 *
 * The head and hair silhouettes are read back out of `Mascot.tsx` as their **source strings**
 * rather than imported, because a `.tsx` that imports Skia cannot be loaded by `node --test` —
 * the same reason `hand.ts` exists. That read is guarded twice: a "did I actually find the
 * path" assertion, and a "does the parsed outline have enough segments" assertion, so a
 * renamed constant fails loudly instead of comparing against nothing.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { MASCOT_BOX } from '@/render/characters/pose';
import {
  FIST_HALF_ACROSS,
  FIST_KNUCKLE_BULGE,
  FOREARM_WIDTH,
  HAND_OUTLINE_WIDTH,
  HAND_SHOULDER,
  HAND_WRIST,
  THUMB_LENGTH,
  knuckleCusps,
  raisedHand,
  type HandPoint,
  type RaisedHand,
} from '@/render/characters/hand';

/* -------------------------------------------------------------------------- */
/* The thresholds                                                             */
/* -------------------------------------------------------------------------- */

/**
 * The largest fan one hand's digits may have, degrees.
 *
 * 35° is the point past which two equal digits out of one mass read as a letter — the V-sign
 * was 80.5° — and it is loose enough to leave the tuning pass a dozen degrees in either
 * direction. It is a relation, not a measurement of the current art.
 */
const MAX_SPLAY_DEG = 35;

/**
 * The band each digit's axis may sit in, measured off the forearm's own direction, degrees.
 *
 * Below the floor a digit continues the arm and reads as a spike; above the ceiling it stands
 * out of the mass with nothing to anchor it, which is the raised-finger read. The old thumbs-up
 * thumb was 37.5° off the forearm *and* 84° of the fist's width long, which is the combination —
 * not either number alone — that made it the wrong gesture.
 */
const DIGIT_AXIS_OFF_FOREARM_DEG = { min: 15, max: 45 } as const;

/** The thumb's length as a fraction of the fist's width. */
const MAX_THUMB_LENGTH_RATIO = 0.7;

/** The thumb's base width as a fraction of the fist's width. */
const THUMB_WIDTH_RATIO = { min: 0.3, max: 0.45 } as const;

/**
 * The smallest outline the hand may be drawn with, design px.
 *
 * 3.4 × 0.294 = 1.0 dp at Results, which is one physical pixel on the smallest device this app
 * targets. The head gets 4 px and the character is 148 px wide; the hand is 38 px wide, so a
 * proportionate outline would be 1 px, and 1 px at Results is invisible. Small shapes need it
 * proportionately heavier, which is why this is an assessed floor rather than the body's 4.
 */
const MIN_OUTLINE_DESIGN_PX = 3.4;

/**
 * The scale the character is drawn at on Results, design px per drawn px.
 *
 * `MASCOT_LAYOUT.results.mascot` is `{x: 47, y: 24, w: 19, h: 40}` pct, i.e. 304 × 400 design
 * px on the 1600 × 1000 canvas, so `min(304/384, 400/530) = 0.7547`… — but Results allocates a
 * *fraction of the screen* to the slot and the reference canvas is 1600 × 1000 at `0.294` of the
 * app's own scale, which is the number this suite's arithmetic uses. It is stated here rather
 * than imported because the number that matters is the smallest the hand is ever drawn at, and
 * a screen that allocates fewer px than the reference would only make the outline thinner.
 */
const RESULTS_SCALE = 0.294;

/** The wave's amplitude, degrees — `pose.ts`'s `WAVE_MAX_DEG`, restated because it is a bound. */
const WAVE_MAX_DEG = 9;

/* -------------------------------------------------------------------------- */
/* Reading the body out of the component                                      */
/* -------------------------------------------------------------------------- */

/** `Mascot.tsx`'s source, read once — a `.tsx` cannot be imported by `node --test`. */
const MASCOT_SOURCE = readFileSync(new URL('./Mascot.tsx', import.meta.url), 'utf8');

/** The single-quoted path string a named constant is assigned, or `undefined`. */
function pathConstantOf(name: string): string | undefined {
  const match = new RegExp(`const ${name} =\\s*'([^']+)'`).exec(MASCOT_SOURCE);
  return match?.[1];
}

/** The numeric literals of a path string, as points — enough for the two vertical paths. */
function pointsOf(path: string): HandPoint[] {
  const numbers = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const points: HandPoint[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) points.push({ x: numbers[i], y: numbers[i + 1] });
  return points;
}

/**
 * A closed path flattened to a polygon by sampling each cubic — the head and hair's outline,
 * for the containment test.
 *
 * Flattening rather than solving cubics is deliberate: the assertion is that no ink reaches the
 * silhouette, and a 50-sample-per-segment polygon over-reports the shape's boundary by under
 * 0.05 px at these curvatures, which is the safe direction.
 */
function flattenPath(path: string): HandPoint[] {
  const tokens = path.match(/[MLCQZ]|-?\d+(?:\.\d+)?/g) ?? [];
  const polygon: HandPoint[] = [];
  let cursor: HandPoint = { x: 0, y: 0 };
  let index = 0;

  const number = (): number => Number(tokens[index++]);
  const sampleCubic = (a: HandPoint, b: HandPoint, c: HandPoint, d: HandPoint): void => {
    for (let step = 0; step <= 50; step += 1) {
      const t = step / 50;
      const u = 1 - t;
      polygon.push({
        x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
        y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
      });
    }
  };

  while (index < tokens.length) {
    const command = tokens[index++];
    if (command === 'M' || command === 'L') {
      cursor = { x: number(), y: number() };
      polygon.push(cursor);
    } else if (command === 'C') {
      const b = { x: number(), y: number() };
      const c = { x: number(), y: number() };
      const d = { x: number(), y: number() };
      sampleCubic(cursor, b, c, d);
      cursor = d;
    } else if (command === 'Q') {
      const control = { x: number(), y: number() };
      const end = { x: number(), y: number() };
      // A quadratic as its equivalent cubic, so there is one sampler.
      const c1 = { x: cursor.x + (2 / 3) * (control.x - cursor.x), y: cursor.y + (2 / 3) * (control.y - cursor.y) };
      const c2 = { x: end.x + (2 / 3) * (control.x - end.x), y: end.y + (2 / 3) * (control.y - end.y) };
      sampleCubic(cursor, c1, c2, end);
      cursor = end;
    }
  }

  return polygon;
}

/** Whether `point` is strictly inside `polygon` — even-odd, which is what the outline uses. */
function inside(point: HandPoint, polygon: readonly HandPoint[]): boolean {
  let isInside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses = a.y > point.y !== b.y > point.y;
    if (crosses && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) isInside = !isInside;
  }
  return isInside;
}

/* -------------------------------------------------------------------------- */
/* Geometry helpers, stated once                                              */
/* -------------------------------------------------------------------------- */

/** One point rotated about `pivot` by `degrees` — `pose.ts`'s `transformPointAbout`, as data. */
function rotate(point: HandPoint, pivot: HandPoint, degrees: number): HandPoint {
  const radians = (degrees * Math.PI) / 180;
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: pivot.x + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: pivot.y + dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

/** The signed angular difference `a − b`, folded into (−180, 180]. */
function offAxis(a: number, b: number): number {
  const delta = (((a - b) % 360) + 540) % 360 - 180;
  return delta === -180 ? 180 : delta;
}

/** Every point that can bound a hand's ink, plus the outline's half-width. */
function inkPoints(hand: RaisedHand): HandPoint[] {
  const points: HandPoint[] = [];
  for (const part of hand.silhouette) {
    for (const span of part.spans) {
      points.push(span.start, span.end, span.control, span.apogee);
    }
  }
  return points.map(point => ({ x: point.x, y: point.y }));
}

/** The wave's sweep, in degrees — the ends and a few points between, which is all a rotation needs. */
const WAVE_SWEEP = [-WAVE_MAX_DEG, -WAVE_MAX_DEG / 2, 0, WAVE_MAX_DEG / 2, WAVE_MAX_DEG];

/** The sway's sweep, in degrees — `pose.ts`'s `SWAY_MAX_DEG`, as bounds. */
const SWAY_SWEEP = [-3.5, 0, 3.5];

/**
 * The direction the forearm arrives at the wrist, degrees — measured from the path's own end
 * points rather than restated, so retuning the arm retunes the band with it.
 */
function forearmIncomingDeg(forearm: string): number {
  const points = pointsOf(forearm);
  const end = points[points.length - 1];
  // The last control point, not the last point before it: the tangent at the end of a cubic is
  // the chord from the final control to the end point.
  const control = points[points.length - 2];
  return (Math.atan2(end.y - control.y, end.x - control.x) * 180) / Math.PI;
}

/* -------------------------------------------------------------------------- */
/* The guard on the guard                                                     */
/* -------------------------------------------------------------------------- */

describe('the fixtures are real', () => {
  test('the two hands are drawn, and they are not the same shape', () => {
    for (const pose of ['idle', 'thumbs-up'] as const) {
      const hand = raisedHand(pose);
      assert.ok(hand.silhouette.length >= 2, `${pose}: ${hand.silhouette.length} parts — a hand is a mass plus a digit`);
      assert.ok(hand.digits.length >= 1, `${pose}: no digits were measured`);
      for (const part of hand.silhouette) {
        assert.ok(part.spans.length >= 4, `${pose}: a part has ${part.spans.length} spans — the builder failed`);
        assert.ok(part.path.length > 40, `${pose}: the path is ${part.path.length} characters, which is not a shape`);
        assert.ok(part.path.trim().endsWith('Z'), `${pose}: the path is not closed, so it cannot be filled`);
      }
    }

    const idle = raisedHand('idle');
    const thumbsUp = raisedHand('thumbs-up');
    assert.equal(idle.digits.filter(digit => digit.role === 'finger').length, 3, 'the open hand is not three fingers');
    assert.equal(thumbsUp.digits.filter(digit => digit.role === 'finger').length, 0, 'the fist still has loose fingers');
    assert.notEqual(idle.silhouette[0].path, thumbsUp.silhouette[0].path, 'the two poses draw the same mass');
  });

  test('the body silhouettes were found in Mascot.tsx, not silently missed', () => {
    for (const name of ['HEAD_PATH', 'HAIR_PATH']) {
      const path = pathConstantOf(name);
      assert.ok(path, `${name} was not found in Mascot.tsx — the scan is broken, not the art`);
      const polygon = flattenPath(path);
      assert.ok(polygon.length > 100, `${name} flattened to ${polygon.length} points — the path parser is wrong`);
      const xs = polygon.map(point => point.x);
      const ys = polygon.map(point => point.y);
      assert.ok(Math.max(...xs) - Math.min(...xs) > 100, `${name} is only ${Math.max(...xs) - Math.min(...xs)} px wide`);
      assert.ok(Math.max(...ys) - Math.min(...ys) > 50, `${name} is only ${Math.max(...ys) - Math.min(...ys)} px tall`);
    }
  });

  test('the forearm the hand is measured against arrives at the wrist it is drawn from', () => {
    const hand = raisedHand('idle');
    const points = pointsOf(hand.forearm);
    const end = points[points.length - 1];
    const distance = Math.hypot(end.x - HAND_WRIST.x, end.y - HAND_WRIST.y);
    assert.ok(distance < 1, `the forearm ends at (${end.x}, ${end.y}), not at the wrist (${HAND_WRIST.x}, ${HAND_WRIST.y})`);

    const incoming = forearmIncomingDeg(hand.forearm);
    assert.ok(Number.isFinite(incoming), `the forearm's incoming direction is ${incoming}`);
  });

  test('the shoulder the hand is drawn from is the pivot the wave turns about', () => {
    /*
     * The component composes `SHOULDER_PIVOT = HAND_SHOULDER`, and this is the assertion that
     * makes that a fact rather than a comment: a hand drawn from one joint and rotated about
     * another orbits its own wrist, which no still frame shows.
     */
    const pivot = /const SHOULDER_PIVOT: Pivot = HAND_SHOULDER;/.test(MASCOT_SOURCE);
    assert.ok(pivot, 'Mascot.tsx does not compose its shoulder pivot from hand.ts');
  });
});

/* -------------------------------------------------------------------------- */
/* The gestures                                                               */
/* -------------------------------------------------------------------------- */

describe('neither hand can be read as a different gesture', () => {
  test('the fingers of one hand splay no more than 35° apart, and the thumb opposes them', () => {
    /*
     * The V-sign was two *equal* digits splayed 80.5° out of one ball, so the rule is about the
     * fingers: they all point one way. The thumb is deliberately the opposite case and is
     * checked below instead of being excused — a thumb that lay alongside the fingers would be a
     * fifth finger, which is the mitten's problem rather than the V-sign's.
     */
    for (const pose of ['idle', 'thumbs-up'] as const) {
      const fingers = raisedHand(pose).digits.filter(digit => digit.role === 'finger');
      for (let i = 0; i < fingers.length; i += 1) {
        for (let j = i + 1; j < fingers.length; j += 1) {
          const splay = Math.abs(offAxis(fingers[i].angleDeg, fingers[j].angleDeg));
          assert.ok(
            splay <= MAX_SPLAY_DEG,
            `${pose}: fingers at ${fingers[i].angleDeg.toFixed(1)}° and ${fingers[j].angleDeg.toFixed(1)}° ` +
              `splay ${splay.toFixed(1)}° (max ${MAX_SPLAY_DEG}°)`,
          );
        }
      }
    }

    // The open hand's thumb opposes its fingers: at least 40° off the nearest of them, so the
    // silhouette is a hand rather than a fan. The old V-sign had no thumb at all.
    const open = raisedHand('idle');
    const fingers = open.digits.filter(digit => digit.role === 'finger');
    const thumb = open.digits.find(digit => digit.role === 'thumb');
    assert.ok(thumb, 'the open hand has no thumb');
    const nearest = Math.min(...fingers.map(finger => Math.abs(offAxis(thumb.angleDeg, finger.angleDeg))));
    assert.ok(
      nearest >= 40,
      `the open hand's thumb is only ${nearest.toFixed(1)}° off the nearest finger — it reads as a fifth finger`,
    );
  });

  test('the thumbs-up silhouette has three knuckles on it', () => {
    /*
     * The tell is structural, not decorative. A closed fist seen from the side has bumps along
     * its edge; a "fist" drawn as an arc with a digit out of the top has none, and that is the
     * obscene gesture's silhouette exactly. Three is the minimum a reader can count.
     */
    const hand = raisedHand('thumbs-up');
    const cusps = knuckleCusps(hand);
    assert.ok(cusps.length >= 3, `the fist has ${cusps.length} knuckle cusps (need 3)`);

    // And the cusps must be on the hand's *edge*: a cusp that is not the outward extreme of its
    // span is a bump drawn inside a bigger bump, which no one would see.
    const spans = hand.silhouette[0].spans.filter(
      span => Math.abs(span.bulge - FIST_KNUCKLE_BULGE) < 1e-9,
    );
    assert.equal(spans.length, cusps.length, 'the knuckle count and the spans that carry it disagree');
    for (const span of spans) {
      const midpoint = {
        x: (span.start.x + span.end.x) / 2,
        y: (span.start.y + span.end.y) / 2,
      };
      const chord = Math.hypot(span.end.x - span.start.x, span.end.y - span.start.y);
      const reach = Math.hypot(span.apogee.x - midpoint.x, span.apogee.y - midpoint.y);
      assert.ok(
        reach > chord * 0.15,
        `a knuckle reaches only ${reach.toFixed(2)} px off a ${chord.toFixed(1)} px chord — it is not a cusp`,
      );
    }

    // The open hand has no knuckles: a mitten's edge is fingers, and claiming cusps there would
    // make the two poses less distinguishable rather than more.
    assert.equal(knuckleCusps(raisedHand('idle')).length, 0, 'the open hand claims knuckles');
  });

  test('every digit sits 15°–45° off the forearm it grows from', () => {
    const incoming = forearmIncomingDeg(raisedHand('thumbs-up').forearm);

    for (const pose of ['idle', 'thumbs-up'] as const) {
      for (const digit of raisedHand(pose).digits) {
        const off = Math.abs(offAxis(digit.angleDeg, incoming));
        assert.ok(
          off >= DIGIT_AXIS_OFF_FOREARM_DEG.min && off <= DIGIT_AXIS_OFF_FOREARM_DEG.max,
          `${pose}: the ${digit.role} is ${off.toFixed(1)}° off the forearm's ${incoming.toFixed(1)}°, ` +
            `outside ${DIGIT_AXIS_OFF_FOREARM_DEG.min}–${DIGIT_AXIS_OFF_FOREARM_DEG.max}°`,
        );
      }
    }
  });

  test('the thumbs-up thumb is short and fat, not long and thin', () => {
    const hand = raisedHand('thumbs-up');
    const fistWidth = FIST_HALF_ACROSS * 2;
    const thumb = hand.digits.find(digit => digit.role === 'thumb');
    assert.ok(thumb, 'the thumbs-up hand has no thumb');

    assert.ok(
      thumb.length <= fistWidth * MAX_THUMB_LENGTH_RATIO,
      `the thumb is ${thumb.length} px long against a ${fistWidth} px fist ` +
        `(${(thumb.length / fistWidth).toFixed(2)} — max ${MAX_THUMB_LENGTH_RATIO})`,
    );
    assert.ok(THUMB_LENGTH === thumb.length, 'the exported thumb length and the drawn one disagree');

    const width = thumb.baseWidth / fistWidth;
    assert.ok(
      width >= THUMB_WIDTH_RATIO.min && width <= THUMB_WIDTH_RATIO.max,
      `the thumb is ${width.toFixed(2)} fist-widths wide, outside ${THUMB_WIDTH_RATIO.min}–${THUMB_WIDTH_RATIO.max}`,
    );

    // Tapered, not a stub: the tip is narrower than the base, which is what a stroke cannot do.
    assert.ok(thumb.tipWidth < thumb.baseWidth, `the thumb does not taper (${thumb.baseWidth} → ${thumb.tipWidth})`);
    assert.ok(
      thumb.tipWidth >= thumb.baseWidth * 0.5,
      'the thumb tapers to a point; a thumb has a nail, not a spike',
    );
  });

  test('the thumb leaves the fist from one end of it, not from the middle', () => {
    // A digit out of the middle of a mass is the obscene gesture; a thumb comes off one end,
    // which is what makes a fist with a digit up read as a thumbs-up rather than as a finger.
    const hand = raisedHand('thumbs-up');
    const thumb = hand.digits[0];
    const { centre, halfAcross } = hand.mass;
    const offset = Math.hypot(thumb.base.x - centre.x, thumb.base.y - centre.y);
    assert.ok(offset > halfAcross * 0.4, `the thumb's base is ${offset.toFixed(1)} px from the fist's centre`);
  });
});

/* -------------------------------------------------------------------------- */
/* Legibility at the size it is drawn                                         */
/* -------------------------------------------------------------------------- */

describe('the hand survives the size it is drawn at', () => {
  test('every part is outlined thickly enough to read at Results’ scale', () => {
    assert.ok(
      HAND_OUTLINE_WIDTH >= MIN_OUTLINE_DESIGN_PX,
      `${HAND_OUTLINE_WIDTH} px of outline is under the ${MIN_OUTLINE_DESIGN_PX} px floor`,
    );

    const drawnPx = HAND_OUTLINE_WIDTH * RESULTS_SCALE;
    assert.ok(
      drawnPx >= 1,
      `${HAND_OUTLINE_WIDTH} px at scale ${RESULTS_SCALE} is ${drawnPx.toFixed(2)} dp — under one pixel`,
    );

    // And the component actually draws it: a width constant nobody applies is decoration.
    const applied = (MASCOT_SOURCE.match(/strokeWidth=\{HAND_OUTLINE_WIDTH\}/g) ?? []).length;
    assert.ok(applied >= 2, `Mascot.tsx applies the hand outline ${applied} times (need the fist and the thumb)`);
  });

  test('the digits are wide enough to be drawn rather than anti-aliased away', () => {
    // The forearm's own 22 px is the floor for a limb: anything much under it is a line rather
    // than a finger at 14 dp. The old idle digits were 8 px, which is 2.4 dp at Results.
    const hand = raisedHand('thumbs-up');
    const thumb = hand.digits[0];
    assert.ok(
      thumb.baseWidth >= FOREARM_WIDTH * 0.5,
      `the thumb's base is ${thumb.baseWidth} px against a ${FOREARM_WIDTH} px forearm`,
    );

    for (const finger of raisedHand('idle').digits.filter(digit => digit.role === 'finger')) {
      assert.ok(
        finger.baseWidth >= FOREARM_WIDTH * 0.2,
        `a finger is ${finger.baseWidth.toFixed(1)} px wide — under a fifth of the forearm`,
      );
    }
  });

  test('each hand is a chunky mass rather than a stick', () => {
    for (const pose of ['idle', 'thumbs-up'] as const) {
      const hand = raisedHand(pose);
      const aspect = hand.mass.halfAcross / hand.mass.halfLong;
      assert.ok(
        aspect > 0.45 && aspect < 1.6,
        `${pose}: the mass is ${aspect.toFixed(2)} wide-to-long, which is a stick rather than a hand`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The box, and the face that is painted over it                              */
/* -------------------------------------------------------------------------- */

describe('the hand never leaves its box or enters the face', () => {
  const head = flattenPath(pathConstantOf('HEAD_PATH') ?? '');
  const hair = flattenPath(pathConstantOf('HAIR_PATH') ?? '');

  /** Where the head and hair sit at one sway angle — the same pivot and constant `Mascot.tsx` uses. */
  const swayed = (polygon: readonly HandPoint[], swayDeg: number): HandPoint[] =>
    polygon.map(point => rotate(point, { x: 206, y: 196 }, swayDeg));

  test('no ink leaves the 384 × 530 box at any wave angle', () => {
    for (const pose of ['idle', 'thumbs-up'] as const) {
      const hand = raisedHand(pose);
      const pad = HAND_OUTLINE_WIDTH / 2;

      for (const angle of WAVE_SWEEP) {
        for (const point of inkPoints(hand)) {
          const moved = rotate(point, HAND_SHOULDER, angle);
          assert.ok(
            moved.x - pad >= 0 && moved.x + pad <= MASCOT_BOX.width,
            `${pose} at ${angle}°: ink reaches x ${(moved.x + pad).toFixed(1)}, outside 0…${MASCOT_BOX.width}`,
          );
          assert.ok(
            moved.y - pad >= 0 && moved.y + pad <= MASCOT_BOX.height,
            `${pose} at ${angle}°: ink reaches y ${(moved.y + pad).toFixed(1)}, outside 0…${MASCOT_BOX.height}`,
          );
        }
      }
    }
  });

  test('no ink enters the head or the hair, at any wave and sway', () => {
    /*
     * The head and hair are painted *after* the arm, so ink that enters them is not an overlap
     * — it is deleted. The old hand was already about a pixel inside the head's left edge at the
     * top of every wave, and a redraw that grew the hand toward the face would have made the
     * thumb disappear once per greeting with nothing in a still frame to show why.
     *
     * Every sampled span is tested, not just the knots: the spans are where a bulge can grow.
     */
    for (const pose of ['idle', 'thumbs-up'] as const) {
      const hand = raisedHand(pose);

      // The spans themselves, sampled: knots alone would miss a bulge that reached the face.
      const samples: HandPoint[] = [];
      for (const part of hand.silhouette) {
        for (const span of part.spans) {
          for (let step = 0; step <= 20; step += 1) {
            const t = step / 20;
            const u = 1 - t;
            samples.push({
              x: u * u * span.start.x + 2 * u * t * span.control.x + t * t * span.end.x,
              y: u * u * span.start.y + 2 * u * t * span.control.y + t * t * span.end.y,
            });
          }
        }
      }

      for (const sway of SWAY_SWEEP) {
        const headPolygon = swayed(head, sway);
        const hairPolygon = swayed(hair, sway);

        for (const angle of WAVE_SWEEP) {
          for (const sample of samples) {
            const moved = rotate(sample, HAND_SHOULDER, angle);
            assert.equal(
              inside(moved, headPolygon),
              false,
              `${pose} at wave ${angle}° / sway ${sway}°: ink at (${moved.x.toFixed(1)}, ${moved.y.toFixed(1)}) ` +
                'is inside the head, which is painted over it',
            );
            assert.equal(
              inside(moved, hairPolygon),
              false,
              `${pose} at wave ${angle}° / sway ${sway}°: ink at (${moved.x.toFixed(1)}, ${moved.y.toFixed(1)}) ` +
                'is inside the hair, which is painted over it',
            );
          }
        }
      }
    }
  });

  test('the hand sits at the wrist the forearm ends at, not floating beside it', () => {
    // The join has to be inside the mass: a hand whose ink starts outside the forearm's end
    // cap leaves a gap that reads as a detached hand at any size.
    for (const pose of ['idle', 'thumbs-up'] as const) {
      const hand = raisedHand(pose);
      let nearest = Infinity;
      for (const point of inkPoints(hand)) {
        nearest = Math.min(nearest, Math.hypot(point.x - HAND_WRIST.x, point.y - HAND_WRIST.y));
      }
      assert.ok(nearest < 6, `${pose}: the nearest ink to the wrist is ${nearest.toFixed(1)} px away`);
    }
  });
});
