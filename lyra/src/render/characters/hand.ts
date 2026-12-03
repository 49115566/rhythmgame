/**
 * The mascot's raised hand — geometry only, in design px inside the 384 × 530 box.
 *
 * The hand is the one part of the mascot where the drawing has to *say* something: at
 * Results the `thumbs-up` pose is a judgement made by a character, and at Home the open hand
 * is a wave. Both read wrong when they were bare strokes — the raised fist was a featureless
 * ball with a long thin digit standing straight out of it, which is the middle-finger
 * pictogram rather than a thumbs-up, and the idle hand was two equal sticks splayed 80° out
 * of a ball, which is a peace sign. `hand.test.ts` pins what makes the shapes readable; this
 * file is where the numbers that satisfy it live.
 *
 * # Why this is its own module, and why it imports nothing
 *
 * Same mechanical reason as `pose.ts` and `palette.ts`: a module that imports
 * `@shopify/react-native-skia` cannot be loaded by `node --test`, so anything a test has to
 * measure must live somewhere Node can import. This file has **no imports at all**, not even
 * `pose.ts`'s `degToRad`: its arithmetic is *geometry* (where ink goes), and `pose.ts` owns
 * *motion* (when it moves). Keeping the split exact means `pose.test.ts`'s reachability scan
 * can assert the empty import list here the way it does on `palette.ts`.
 *
 * # What the shapes are, and why these ones
 *
 * A hand at Results scale is about 13 dp across — `0.294` of design px, the Results mascot's
 * own fit. At that size an arrangement of digits carries no information; only a silhouette
 * and a step do. So both poses are built the same way:
 *
 * - **One chunky mass**, square-ish rather than round, so its corners read as a fist rather
 *   than a ball. `FIST_HALF_LONG` × `FIST_HALF_ACROSS` is 34 × 38 design px — 10 × 11 dp at
 *   Results.
 * - **The mass's edge away from the head is scalloped**, not smooth: `FIST_KNUCKLE_BULGE`
 *   over three spans. Three cusps in a silhouette read as folded fingers even when the arcs
 *   between them are too small to resolve, which is exactly the property a smooth ball lacks.
 * - **The thumb is short, fat and off-centre**: `THUMB_LENGTH` is under half the fist's width,
 *   and its base is wider than its tip. A long thin digit out of the middle of a mass is the
 *   obscene gesture; a short fat one off one end of a wide mass is a thumb.
 * - **A step where the thumb folds over the fist.** The knot beside the thumb's base carries a
 *   *negative* bulge, so the silhouette dips between the thumb and the fist's corner. That
 *   valley, plus the thumb's own closed outline — whose base line becomes the crease across
 *   the join — is what says "thumb over a fist" rather than "finger out of a ball".
 *
 * The idle hand is the same discipline the other way round: **one** fused mitten whose fingers
 * all point the same way, separated by notches carved out of the silhouette, plus a thumb that
 * opposes them. Two equal digits extruded from a ball are inevitably a V-sign; one mass with
 * notches cannot be, whatever an outline does at a smaller size.
 *
 * # The head is the hard constraint
 *
 * The wave turns this whole group ±`WAVE_MAX_DEG` about {@link HAND_SHOULDER}, and the head
 * and hair are painted *after* the arm — so any ink that swings past the fringe is silently
 * eaten by the face. The hair's left edge is at x ≈ 126 and the sway brings it to ≈ 120, which
 * leaves the hand almost no room on its right. So the mass grows **left and down**: the fist's
 * centre sits left of the wrist and its knuckles face away from the head. `hand.test.ts`
 * sweeps every span's control and apogee through both wave extremes and asserts the ink stays
 * left of the head and inside the box.
 *
 * # One owner for a stroke width the test needs
 *
 * {@link HAND_OUTLINE_WIDTH} is 4 design px — the same pass the head, hair, torso and skirt
 * get — which is 1.18 dp at Results' 0.294. Anything thinner disappears into the skin at that
 * scale, and the test says so rather than leaving it to taste.
 */

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

/** A point in design px, origin at the character box's top-left. */
export type HandPoint = { x: number; y: number };

/**
 * One span of a part's outline: a straight line when `bulge` is 0, otherwise the quadratic
 * that passes through `apogee`.
 *
 * `control` is the quadratic's control point and is kept, rather than only the flattened
 * path, because it is the *outside* of the curve: a test that asserted the ink is clear of
 * the head on `start`/`end` alone would miss a bulge that grew into the face.
 */
export type HandSpan = {
  start: HandPoint;
  end: HandPoint;
  control: HandPoint;
  /** The point on the span furthest from its chord — the ink's extreme along the bulge. */
  apogee: HandPoint;
  /** Signed distance from the chord to `apogee`, design px. Negative is a notch. */
  bulge: number;
};

/** One filled part of a hand. */
export type HandPart = {
  /** The filled, closed SVG path. */
  path: string;
  /** The outline in traversal order — the numbers every measurement is taken from. */
  spans: readonly HandSpan[];
};

/** A digit, measured on the axis a reader would draw between its base and its tip. */
export type HandDigit = {
  /** `finger` digits are folded in `thumbs-up`; `thumb` is the one that stands up. */
  role: 'finger' | 'thumb';
  /** Where the digit leaves the mass. */
  base: HandPoint;
  /** The furthest point of the digit, including its rounded tip. */
  tip: HandPoint;
  /** `base` → `tip` direction, degrees, screen convention: 0 is +x, −90 is up. */
  angleDeg: number;
  /** Base to tip, design px. */
  length: number;
  /** Cross-section at the base and at the tip, design px. */
  baseWidth: number;
  tipWidth: number;
};

/** One pose's raised hand: what to draw, and what to measure. */
export type RaisedHand = {
  /** The forearm, stroked from the shoulder to the wrist. */
  forearm: string;
  /** Filled parts in draw order. Each is outlined with `HAND_OUTLINE_WIDTH` after its fill. */
  silhouette: readonly HandPart[];
  /** The digits in this pose. `thumbs-up` has one; `idle` has three fingers and a thumb. */
  digits: readonly HandDigit[];
  /** The mass's own centre and half-extents, design px — what "fist width" means below. */
  mass: { centre: HandPoint; halfLong: number; halfAcross: number };
};

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

/** Degrees → radians. Local, because this file imports nothing; see the header. */
const RAD = Math.PI / 180;

/**
 * The raised arm's shoulder — the pivot the wave turns about.
 *
 * `Mascot.tsx` composes this into its own `SHOULDER_PIVOT`, and `hand.test.ts` checks the two
 * are the same point: the joint the hand is drawn from and the joint the wave rotates about
 * have to be one number, or the hand orbits its own wrist.
 */
export const HAND_SHOULDER: HandPoint = { x: 162, y: 220 };

/**
 * Where the forearm ends and the hand begins.
 *
 * Moved 7 px left and 5 px down from the sphere-era `(102, 124)`: the redrawn mass is centred
 * left of the wrist so it can grow without reaching into the fringe, and the wrist has to be
 * inside the mass for the two to merge into one limb.
 */
export const HAND_WRIST: HandPoint = { x: 95, y: 129 };

/** The forearm, stroked: shoulder to wrist, with the bend of a wave rather than a stick. */
export const FOREARM_PATH = 'M 164 224 C 150 196 125 162 95 129';

/** The forearm's stroke width, design px — unchanged from the resting arm's. */
export const FOREARM_WIDTH = 22;

/**
 * The outline pass every hand part gets, design px.
 *
 * The same 4 px the head, hair, torso and skirt are stroked with, so the hand belongs to the
 * same drawing. It is also why the hand reads at Results: 4 × 0.294 = 1.18 dp of separation
 * between the hand and the stage, and between the thumb and the fist.
 */
export const HAND_OUTLINE_WIDTH = 4;

/**
 * The thumb's direction in the `thumbs-up` pose, degrees: up, leaning 4° toward the fist.
 *
 * The band matters more than the value. The forearm arrives at the wrist at −132°, so a digit
 * within 15° of that reads as a spike continuing the arm and one within 15° of straight up out
 * of the middle of a mass reads as a raised finger; `hand.test.ts` pins the 15°–45° band and
 * this angle sits at 38° off the forearm, inside it with room for the tuning pass.
 */
export const THUMB_UP_ANGLE_DEG = -94;

/** The open hand's thumb, degrees: across the palm's lower edge, opposing the fingers. */
export const IDLE_THUMB_ANGLE_DEG = -160;

/**
 * The hand's own axis, degrees — 21° off the forearm's, so the wrist reads as bent rather than
 * as a stick with a lump on the end. The fist is laid out along this axis.
 */
export const HAND_AXIS_DEG = -105;

/** The fist's half-extents along its own axis and across it, design px. */
export const FIST_HALF_LONG = 17;
export const FIST_HALF_ACROSS = 19;

/**
 * `Tuning choice:` how far each knuckle span bulges past the fist's straight edge, design px.
 *
 * Four px is 1.2 dp at Results — below the size at which a bump is *drawn*, and exactly at the
 * size at which three cusps make an edge read as something other than an arc. The test's
 * floor is that there are three of them, not that any one is this wide.
 */
export const FIST_KNUCKLE_BULGE = 4;

/**
 * The fist's centre, design px: left of the wrist and below the hand's top, so the mass can be
 * wide without its upper-right corner swinging into the hair at the top of a wave.
 */
export const FIST_CENTRE: HandPoint = { x: 78, y: 115 };

/** The thumb, design px: short, fat, and less than half the fist's width. */
export const THUMB_LENGTH = 17;
export const THUMB_BASE_WIDTH = 15;
export const THUMB_TIP_WIDTH = 10;

/** How deep the thumb's base is inset into the mass, so the join is solid rather than seamed. */
const DIGIT_INSET = 5;

/**
 * `Tuning choice:` how far a notch reaches toward the palm, as a fraction of the longest finger.
 *
 * 0.72 leaves the valley about a quarter of the finger's length deep — a notch, not a gap
 * between prongs. The V-sign this replaced had its notch at half the digits' reach with the
 * digits splayed 80° either side of it.
 */
export const MITTEN_NOTCH_PULLBACK = 0.28;

/* -------------------------------------------------------------------------- */
/* Small geometry helpers                                                     */
/* -------------------------------------------------------------------------- */

/** A unit vector at `degrees`, screen convention (y down). */
function dir(degrees: number): HandPoint {
  return { x: Math.cos(degrees * RAD), y: Math.sin(degrees * RAD) };
}

/** `point` moved `distance` along `degrees`. */
function at(point: HandPoint, degrees: number, distance: number): HandPoint {
  const d = dir(degrees);
  return { x: point.x + d.x * distance, y: point.y + d.y * distance };
}

/** The direction of `from` → `to`, degrees. */
function angleDeg(from: HandPoint, to: HandPoint): number {
  return Math.atan2(to.y - from.y, to.x - from.x) / RAD;
}

/** A unit vector in `vector`'s direction, or `undefined` for a zero-length one. */
function unit(vector: HandPoint): HandPoint | undefined {
  const length = Math.hypot(vector.x, vector.y);
  if (!(length > 1e-9)) return undefined;
  return { x: vector.x / length, y: vector.y / length };
}

/** The dot product, for choosing a side. */
function dot(a: HandPoint, b: HandPoint): number {
  return a.x * b.x + a.y * b.y;
}

/** A path coordinate: two decimals, `-0` folded, so the strings are stable and readable. */
function px(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/* -------------------------------------------------------------------------- */
/* The path builder                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A point on the outline, and how far the span *after* it bulges outward.
 *
 * The offset is measured from the chord, on whichever side faces away from the mass's own
 * reference point, so a positive bulge always means "further out from the hand" and a negative
 * one is a valley — the fist's thumb step and the mitten's notches. Stating it that way matters
 * because the alternative, signing the bulge against the direction of travel, flips sign
 * halfway round a closed path, and a flipped sign is a dent.
 */
type Knot = { point: HandPoint; bulge: number };

/**
 * A closed path through `knots`, each span a straight line or a quadratic bulge, with the
 * spans returned alongside so the caller can measure the shape it just built.
 *
 * The apogee of a quadratic is half-way to its control, so a span that must reach `bulge` past
 * its chord gets its control at twice that. The quadratic is emitted as the equivalent cubic,
 * since a cubic is what Skia's path parser is handed for every other curve in this art set.
 */
function closedPathThrough(
  knots: readonly Knot[],
  reference: HandPoint,
): { path: string; spans: HandSpan[] } {
  const commands = [`M ${px(knots[0].point.x)} ${px(knots[0].point.y)}`];
  const spans: HandSpan[] = [];

  for (let i = 0; i < knots.length; i += 1) {
    const from = knots[i];
    const to = knots[(i + 1) % knots.length];
    const chord = { x: to.point.x - from.point.x, y: to.point.y - from.point.y };
    const mid = { x: (from.point.x + to.point.x) / 2, y: (from.point.y + to.point.y) / 2 };
    const length = Math.hypot(chord.x, chord.y);

    /*
     * The outward normal: perpendicular to the chord, on the side away from the reference
     * point. A span with no chord (two coincident knots) or no outward side falls back to a
     * straight line, which is the honest answer and cannot happen for the knot lists here.
     */
    let normal: HandPoint | undefined;
    if (length > 1e-9) {
      const candidate = { x: -chord.y / length, y: chord.x / length };
      const outward = { x: mid.x - reference.x, y: mid.y - reference.y };
      normal = dot(candidate, outward) >= 0 ? candidate : { x: -candidate.x, y: -candidate.y };
    }

    if (!normal || Math.abs(from.bulge) < 0.01) {
      commands.push(`L ${px(to.point.x)} ${px(to.point.y)}`);
      spans.push({
        start: from.point,
        end: to.point,
        control: mid,
        apogee: mid,
        bulge: 0,
      });
      continue;
    }

    const control = {
      x: mid.x + normal.x * from.bulge * 2,
      y: mid.y + normal.y * from.bulge * 2,
    };
    const c1 = {
      x: from.point.x + (2 / 3) * (control.x - from.point.x),
      y: from.point.y + (2 / 3) * (control.y - from.point.y),
    };
    const c2 = {
      x: to.point.x + (2 / 3) * (control.x - to.point.x),
      y: to.point.y + (2 / 3) * (control.y - to.point.y),
    };

    commands.push(
      `C ${px(c1.x)} ${px(c1.y)} ${px(c2.x)} ${px(c2.y)} ${px(to.point.x)} ${px(to.point.y)}`,
    );
    spans.push({
      start: from.point,
      end: to.point,
      control,
      apogee: { x: mid.x + normal.x * from.bulge, y: mid.y + normal.y * from.bulge },
      bulge: from.bulge,
    });
  }

  commands.push('Z');
  return { path: commands.join(' '), spans };
}

/**
 * Every point that can bound a part: its spans' ends, controls and apogees.
 *
 * The controls are included even though the curve never reaches them — that makes this a
 * superset of the ink rather than an estimate, which is the safe direction for a clearance
 * assertion.
 */
function boundsOf(spans: readonly HandSpan[]): HandPoint[] {
  const points: HandPoint[] = [];
  for (const span of spans) points.push(span.start, span.end, span.control, span.apogee);
  return points;
}

/* -------------------------------------------------------------------------- */
/* The thumb: a tapered wedge with a rounded tip                              */
/* -------------------------------------------------------------------------- */

type DigitSpec = {
  base: HandPoint;
  angleDeg: number;
  length: number;
  baseWidth: number;
  tipWidth: number;
};

/** A digit's shape and its measurements, from one set of numbers so they cannot drift. */
function digit(spec: DigitSpec): { part: HandPart; digit: HandDigit } {
  const axis = dir(spec.angleDeg);
  const across = { x: -axis.y, y: axis.x };

  // The fill starts inside the mass: a base that stopped exactly on the mass's edge would leave
  // an anti-aliased seam at the join, which is a visible crack at 14 dp.
  const fillBase = {
    x: spec.base.x - axis.x * DIGIT_INSET,
    y: spec.base.y - axis.y * DIGIT_INSET,
  };
  const tipCentre = {
    x: spec.base.x + axis.x * spec.length,
    y: spec.base.y + axis.y * spec.length,
  };

  const baseHalf = spec.baseWidth / 2;
  const tipHalf = spec.tipWidth / 2;

  const p0: HandPoint = { x: fillBase.x - across.x * baseHalf, y: fillBase.y - across.y * baseHalf };
  const p1: HandPoint = { x: fillBase.x + across.x * baseHalf, y: fillBase.y + across.y * baseHalf };
  const q0: HandPoint = { x: tipCentre.x - across.x * tipHalf, y: tipCentre.y - across.y * tipHalf };
  const q1: HandPoint = { x: tipCentre.x + across.x * tipHalf, y: tipCentre.y + across.y * tipHalf };

  /*
   * Four knots, closed: the two sides and the round cap, with the *base* span left as a
   * straight line. The outline pass draws that base line, and it is deliberately inside the
   * mass — it is the crease where the digit folds over the hand, which is what separates a
   * thumb from a finger stuck on the side of a ball. The reference point is the base, so the
   * cap bulges away from the hand whatever the digit's angle.
   */
  const knots: Knot[] = [
    { point: p0, bulge: 0 },
    { point: q0, bulge: tipHalf },
    { point: q1, bulge: 0 },
    { point: p1, bulge: 0 },
  ];
  const built = closedPathThrough(knots, fillBase);

  const tip = { x: tipCentre.x + axis.x * tipHalf, y: tipCentre.y + axis.y * tipHalf };

  return {
    part: { path: built.path, spans: built.spans },
    digit: {
      role: 'thumb',
      base: spec.base,
      tip,
      angleDeg: angleDeg(spec.base, tip),
      length: spec.length,
      baseWidth: spec.baseWidth,
      tipWidth: spec.tipWidth,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* The fist: a rounded square with three knuckles and a thumb step            */
/* -------------------------------------------------------------------------- */

/**
 * The `thumbs-up` mass in its own frame — `along` runs up the hand's axis, `across` runs
 * across it, both in design px from {@link FIST_CENTRE}.
 *
 * Traversed clockwise from the top-left: along the top edge (with the thumb's step just left
 * of the thumb's base), down the right edge over **three knuckle spans**, along the bottom,
 * and up the left edge. The knuckles face away from the head, so their cusps are drawn against
 * the stage rather than into the fringe, and so the hand's right silhouette is the bumpy one.
 */
const FIST_KNOTS: ReadonlyArray<{ along: number; across: number; bulge: number }> = [
  { along: 17, across: -11, bulge: 1 },
  { along: 17, across: -3, bulge: -3 }, // the thumb's step: a valley, not a bump
  { along: 17, across: 5, bulge: 1 },
  { along: 17, across: 12, bulge: 2 },
  { along: 12, across: 19, bulge: 3 },
  { along: 4, across: 19, bulge: FIST_KNUCKLE_BULGE },
  { along: -5, across: 19, bulge: FIST_KNUCKLE_BULGE },
  { along: -14, across: 19, bulge: FIST_KNUCKLE_BULGE },
  { along: -19, across: 12, bulge: 1 },
  { along: -19, across: 0, bulge: 1 },
  { along: -19, across: -12, bulge: 1 },
  { along: -12, across: -19, bulge: 1 },
  { along: 0, across: -19, bulge: 1 },
  { along: 12, across: -19, bulge: 1 },
];

/** Where a point sits in the fist's frame, design px. */
function inFistFrame(along: number, across: number): HandPoint {
  const axis = dir(HAND_AXIS_DEG);
  const side = { x: -axis.y, y: axis.x };
  return {
    x: FIST_CENTRE.x + axis.x * along + side.x * across,
    y: FIST_CENTRE.y + axis.y * along + side.y * across,
  };
}

/** Where the thumb leaves the fist: on the top edge, a little left of the middle. */
const FIST_THUMB_BASE = inFistFrame(FIST_HALF_LONG - 1, -8);

/** The knuckle spans: the three spans down the right edge that carry the fist's cusps. */
const KNUCKLE_BULGE = FIST_KNUCKLE_BULGE;

/**
 * The `thumbs-up` hand: one mass, three knuckles, one thumb.
 *
 * `knuckles` is derived from the spans rather than listed, so the number the test counts and
 * the number the renderer draws cannot disagree.
 */
function thumbsUp(): RaisedHand {
  const knots: Knot[] = FIST_KNOTS.map(knot => ({
    point: inFistFrame(knot.along, knot.across),
    bulge: knot.bulge,
  }));
  const fist = closedPathThrough(knots, FIST_CENTRE);

  const thumb = digit({
    base: FIST_THUMB_BASE,
    angleDeg: THUMB_UP_ANGLE_DEG,
    length: THUMB_LENGTH,
    baseWidth: THUMB_BASE_WIDTH,
    tipWidth: THUMB_TIP_WIDTH,
  });

  return {
    forearm: FOREARM_PATH,
    silhouette: [
      { path: fist.path, spans: fist.spans },
      thumb.part,
    ],
    digits: [thumb.digit],
    mass: {
      centre: FIST_CENTRE,
      halfLong: FIST_HALF_LONG,
      halfAcross: FIST_HALF_ACROSS,
    },
  };
}

/** The knuckle cusps of a part: the apogees of the spans that bulge by {@link KNUCKLE_BULGE}. */
const KNUCKLE_SPAN_BULGE = KNUCKLE_BULGE;

/* -------------------------------------------------------------------------- */
/* The open hand: one mitten with three fingers and an opposing thumb         */
/* -------------------------------------------------------------------------- */

/**
 * The open hand's fingers: direction and length, design px.
 *
 * 30° of total fan, not the 80° the V-sign had, and all three point up and left away from the
 * body — one direction, so the silhouette is a mitten with notches rather than two prongs.
 */
const MITTEN_FINGERS: ReadonlyArray<{ angleDeg: number; length: number }> = [
  { angleDeg: -115, length: 32 },
  { angleDeg: -104, length: 36 },
  { angleDeg: -93, length: 33 },
];

/** The fingers' half-width, design px. */
const MITTEN_FINGER_HALF = 4.5;

/** Where the fingers fan from: just past the wrist, so the palm is not a stick. */
const MITTEN_ORIGIN: HandPoint = at(HAND_WRIST, HAND_AXIS_DEG, 3);

/**
 * The open hand: a fused palm, three fingers in one direction, and an opposing thumb.
 *
 * The outline is built as a *ridge* — the polyline through the three fingertips — with the palm
 * hanging under it, and the notches are the spans *between* consecutive fingertips that dip
 * back short of the ridge. That shape is what keeps the path simple: the dips are interior to
 * the fingers' envelope, so no span has to cross another, which a fingertip-and-valley
 * alternation cannot promise once a fan is drawn as one closed loop (the edges of neighbouring
 * fingers cross behind the notch, and the loops that leaves are drawn as lobes).
 */
function openHand(): RaisedHand {
  const longest = Math.max(...MITTEN_FINGERS.map(finger => finger.length));
  const notchReach = longest * (1 - MITTEN_NOTCH_PULLBACK);

  /** A fingertip's centre, and the point past it that the silhouette's cap turns on. */
  const tipOf = (index: number): HandPoint =>
    at(MITTEN_ORIGIN, MITTEN_FINGERS[index].angleDeg, MITTEN_FINGERS[index].length);

  const tips = MITTEN_FINGERS.map((_, index) => tipOf(index));

  // The notch between fingers `i` and `i + 1`: short of the ridge, on the mean of the two
  // directions, so it is a dip in one mass rather than a gap between two prongs.
  const notch = (index: number): HandPoint =>
    at(MITTEN_ORIGIN, (MITTEN_FINGERS[index].angleDeg + MITTEN_FINGERS[index + 1].angleDeg) / 2, notchReach);

  const knots: Knot[] = [
    { point: at(HAND_WRIST, HAND_AXIS_DEG + 90, -12), bulge: 1 }, // the palm's lower-left
    { point: at(MITTEN_ORIGIN, -128, 14), bulge: 1 }, // the palm's left edge
    { point: tips[0], bulge: 0 },
    { point: notch(0), bulge: 0 },
    { point: tips[1], bulge: 0 },
    { point: notch(1), bulge: 0 },
    { point: tips[2], bulge: 0 },
    { point: at(MITTEN_ORIGIN, -66, 12), bulge: 1 }, // the palm's right edge
    { point: at(HAND_WRIST, HAND_AXIS_DEG + 90, 10), bulge: 1 }, // the palm's lower-right
  ];

  const palmCentre = at(MITTEN_ORIGIN, HAND_AXIS_DEG, -8);
  const palm = closedPathThrough(knots, palmCentre);

  const thumb = digit({
    base: at(MITTEN_ORIGIN, IDLE_THUMB_ANGLE_DEG, 6),
    angleDeg: IDLE_THUMB_ANGLE_DEG,
    length: 19,
    baseWidth: 16,
    tipWidth: 11,
  });

  /*
   * The fingers are one mass, so they are measured as the axes a reader would draw from the
   * palm to each fingertip. That is what `hand.test.ts` splays against 35°, and it is the whole
   * point of the redraw: three axes within 30° of each other cannot be a V-sign, whatever the
   * outline does at a smaller size. Their width is the width the outline gives them — the
   * span between two notches — rather than a stroke width, because there is no stroke.
   */
  const fingerSpacing = Math.abs(
    (notchReach * Math.sin((MITTEN_FINGERS[1].angleDeg - MITTEN_FINGERS[0].angleDeg) * RAD)),
  );

  const fingers: HandDigit[] = MITTEN_FINGERS.map((finger, index) => ({
    role: 'finger' as const,
    base: at(MITTEN_ORIGIN, finger.angleDeg, notchReach),
    tip: tips[index],
    angleDeg: finger.angleDeg,
    length: finger.length,
    baseWidth: fingerSpacing,
    tipWidth: fingerSpacing,
  }));

  return {
    forearm: FOREARM_PATH,
    silhouette: [
      { path: palm.path, spans: palm.spans },
      thumb.part,
    ],
    digits: [...fingers, thumb.digit],
    mass: {
      centre: palmCentre,
      halfLong: longest / 2,
      halfAcross: 14,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* The one entry point                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The raised hand for `pose`.
 *
 * `idle` is the wave — an open mitten; `thumbs-up` is Results' judgement — a closed fist with
 * the thumb up. The two are deliberately different *masses*, not one mass plus a stroke: at
 * 13 dp the difference has to survive on silhouette alone, and a shared ball with a different
 * digit on top cannot.
 */
export function raisedHand(pose: 'idle' | 'thumbs-up'): RaisedHand {
  return pose === 'thumbs-up' ? thumbsUp() : openHand();
}

/**
 * The knuckle cusps of a hand's mass: every span whose bulge is the knuckle depth, in the order
 * the outline traverses them.
 *
 * Exported because it is the number the plan's test names — "the thumbs-up silhouette has at
 * least three knuckle maxima" — and because deriving it keeps it from drifting from the knot
 * table. `hand.test.ts` recomputes it from the spans rather than trusting this list.
 */
export function knuckleCusps(hand: RaisedHand): HandPoint[] {
  return hand.silhouette[0].spans
    .filter(span => Math.abs(span.bulge - KNUCKLE_SPAN_BULGE) < 1e-9)
    .map(span => span.apogee);
}
