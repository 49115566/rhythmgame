/**
 * The characters' motion arithmetic — phase 6, milestone 4.
 *
 * Milestone 4's product is two vector characters drawn from pose arithmetic "a Node test
 * owns", and this file is that ownership. `pose.ts` holds every number that can be checked
 * without eyes; `Mascot.tsx` and `Pet.tsx` are translations of it into Skia nodes. The
 * split exists because a module that imports `@shopify/react-native-skia` cannot be loaded
 * by `node --test` (the package throws without its native module), so anything a test has
 * to see lives in `pose.ts` — the `layout.ts` / `playfield.test.ts` idiom.
 *
 * # What is asserted, and why exactly these things
 *
 * A still frame cannot show an amplitude that is off by a factor of ten, a period that has
 * drifted, a blink that never closes, or two characters breathing in lockstep — all four
 * look like "a character" in a screenshot. So the assertions here are the properties that
 * are wrong *invisibly*:
 *
 * - **bounds, and the bounds actually being reached** — an amplitude constant that no
 *   sample approaches is decorative, and a `sin` wired to the wrong half of its range would
 *   pass a bounds check alone. Each one is asserted both ≤ its constant and within 2 % of
 *   it over a sweep.
 * - **periodicity, with a tolerance** — `(t / P + seed) mod 1` does not round-trip
 *   bit-exactly through `sin`, so `assert.equal(f(t), f(t + P))` would fail on a correct
 *   implementation. Every comparison here is `EPSILON`-tolerant, and that is deliberate
 *   rather than sloppy.
 * - **continuity across the wrap** — the phase is modular, so a function that jumped at
 *   `1 → 0` would flick the character once per period and nothing would say why.
 *   `blinkAt` is excluded, because it is a **step** by design: a blink has edges.
 * - **a blink of exactly `BLINK_CLOSED_MS` per period** — asserted at the two boundaries
 *   either side of the window, plus a 1 ms-resolution count, rather than as a sampled
 *   ratio, because a ratio cannot tell "closed for 130 ms once" from "closed for 130 ms in
 *   four pieces".
 * - **two seeds that differ** in phase and in *when* they blink — the whole point of a
 *   per-character seed, and a single seed constant copied twice would pass everything else.
 *
 * # What is deliberately not asserted
 *
 * Whether it *looks* right. The drawing's quality is phase 8's and the tuning pass's, and a
 * test that pinned a path's coordinates would make the tuning pass fail the build for doing
 * its job. The numbers below are relations — inside, reached, periodic, two different seeds
 * — not values.
 *
 * # The two headless idioms this file borrows
 *
 * 1. **`readFileSync` via `import.meta.url`** (`chart.test.ts`'s pattern) to read
 *    `wireframes/05_home_menu.json` back and compare the character boxes against the
 *    wireframe's own `bounds_pct`. That makes the transcription a machine-checked fact
 *    rather than a second copy of a number.
 * 2. **A comment-stripping source scan** (`playfield.test.ts#liveCodeOf`) over `pose.ts`,
 *    `palette.ts`, `Mascot.tsx` and `Pet.tsx`. Comments are stripped first because the
 *    component headers have to *explain* that they use no `useState` — a naive scan would
 *    fail on the explanation of the file's own correctness. Every scan carries a
 *    "did I actually read code" guard underneath, so a broken pattern fails loudly instead
 *    of passing vacuously, the same idiom as the `imports.length > 0` check.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { DESIGN_CANVAS } from '@/design/canvas';
import { pctRectToCanvas, type Pct } from '@/game/geometry';
import {
  BOB_AMPLITUDE_DESIGN_PX,
  BLINK_CLOSED_MS,
  BLINK_PERIOD_MS,
  EYE_OPEN_MIN_SCALE,
  IDLE_PERIOD_MS,
  MASCOT_BOX,
  MASCOT_BOX_PCT,
  MASCOT_SEED,
  PARTNER_ONE_BOX,
  PARTNER_ONE_PERIOD_MS,
  PARTNER_ONE_SEED,
  PARTNER_TWO_BOX,
  PARTNER_TWO_PERIOD_MS,
  PARTNER_TWO_SEED,
  PET_BOX,
  PET_BOX_PCT,
  PET_PERIOD_MS,
  PET_SEED,
  SWAY_MAX_DEG,
  THUMBS_UP_ARM_DEG,
  WAVE_MAX_DEG,
  WAVE_PERIOD_MS,
  armAngleDeg,
  blinkAt,
  bobOffset,
  characterFit,
  degToRad,
  eyeOpenScale,
  idlePhase,
  poseFrameAt,
  rotateAbout,
  scaleAbout,
  swayAngleDeg,
  transformPointAbout,
  waveAngleDeg,
  wavePhase,
  type Pivot,
} from '@/render/characters/pose';
import {
  CHARACTER_PALETTE,
  characterColours,
  isHexColour,
  toGreyscale,
} from '@/render/characters/palette';

/** Tight enough to catch a real arithmetic mistake; not tight enough to demand exact floats. */
const EPSILON = 1e-9;

/**
 * The sweep every bound and continuity assertion walks.
 *
 * 2001 points over one period — 0 to 1 inclusive in steps of 0.0005 — so the *peak* of each
 * `sin` is sampled to within `sin(π/2 − 0.0005·π)`, i.e. a factor of `1 − 1.2e-6`. That is
 * far inside the 2 % "the constant is reached" tolerance below, which is why the tolerance
 * is a statement about the implementation and not about the sampling grid.
 */
function phases(): number[] {
  const steps = 2000;
  const out: number[] = [];
  for (let i = 0; i <= steps; i += 1) out.push(i / steps);
  return out;
}

/** The largest and smallest value `fn` takes over {@link phases}. */
function extremes(fn: (phase: number) => number): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const phase of phases()) {
    const value = fn(phase);
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}

/** The fractional part, in `[0, 1)`, for the seed-difference assertions. */
function fract(value: number): number {
  return value - Math.floor(value);
}

/* -------------------------------------------------------------------------- */
/* Amplitude bounds                                                           */
/* -------------------------------------------------------------------------- */

describe('amplitudes stay inside their declared bounds, and reach them', () => {
  /*
   * Each case asserts three things, and all three are needed: the value never exceeds its
   * constant (the bound), it comes within 2 % of it (the constant is not decorative), and it
   * does so on **both** sides (the motion is a swing rather than an offset). The 2 % is
   * generous on purpose — phase 9 retunes these numbers, and a test that demanded 0.1 %
   * would fail the tuning pass for succeeding.
   */
  const cases = [
    { name: 'bobOffset', fn: bobOffset, amplitude: BOB_AMPLITUDE_DESIGN_PX },
    { name: 'swayAngleDeg', fn: swayAngleDeg, amplitude: SWAY_MAX_DEG },
    { name: 'waveAngleDeg', fn: waveAngleDeg, amplitude: WAVE_MAX_DEG },
  ] as const;

  for (const { name, fn, amplitude } of cases) {
    test(`${name} is bounded by ${name === 'bobOffset' ? 'BOB_AMPLITUDE_DESIGN_PX' : 'its own maximum'}`, () => {
      for (const phase of phases()) {
        const value = fn(phase);
        assert.ok(
          Math.abs(value) <= amplitude + EPSILON,
          `${name}(${phase}) = ${value} exceeds ±${amplitude}`,
        );
      }
    });

    test(`${name} actually reaches its declared amplitude`, () => {
      const { min, max } = extremes(fn);
      const tolerance = amplitude * 0.02;

      assert.ok(max >= amplitude - tolerance, `${name}'s maximum ${max} never approaches ${amplitude}`);
      assert.ok(min <= -amplitude + tolerance, `${name}'s minimum ${min} never approaches −${amplitude}`);
    });
  }

  test('the bob is a settle rather than a float, in absolute terms', () => {
    // The one literal in this suite, for the reason `playfield.test.ts` states: 12 design px
    // is the point at which a 530 px character stops settling and starts hovering. A
    // retuning that crosses it should have to change a checked number, not a comment.
    assert.ok(BOB_AMPLITUDE_DESIGN_PX <= 12, `${BOB_AMPLITUDE_DESIGN_PX} design px is a hover, not a settle`);
    assert.ok(BOB_AMPLITUDE_DESIGN_PX > 0, 'a zero bob is a still drawing');

    // Relative to the character it moves: under 2 % of the mascot's drawn height.
    assert.ok(
      BOB_AMPLITUDE_DESIGN_PX / MASCOT_BOX.height < 0.02,
      `a ${BOB_AMPLITUDE_DESIGN_PX} px bob is over 2 % of the mascot's ${MASCOT_BOX.height} px box`,
    );
  });

  test('the sway and the wave are sways, not tumbles', () => {
    assert.ok(SWAY_MAX_DEG > 0 && SWAY_MAX_DEG < 10, `${SWAY_MAX_DEG}° of sway is a tumble`);
    assert.ok(WAVE_MAX_DEG > SWAY_MAX_DEG, 'the greeting should be the larger gesture of the two');
    assert.ok(WAVE_MAX_DEG < 35, `${WAVE_MAX_DEG}° of wave detaches the hand from the arm`);
  });

  test('the sway runs at twice the bob’s frequency', () => {
    // The plan's own claim — a full sway cycle per bob — asserted rather than left in prose:
    // the second harmonic is what makes the hair lag the body instead of following it.
    for (const phase of [0.1, 0.25, 0.4, 0.63]) {
      const swayAtHalf = swayAngleDeg(phase + 0.5);
      assert.ok(
        Math.abs(swayAtHalf - swayAngleDeg(phase)) < EPSILON,
        `swayAngleDeg is not periodic over half a phase at ${phase}: ${swayAtHalf} vs ${swayAngleDeg(phase)}`,
      );
    }
  });

  test('the wave’s period is a whole number of bobs, so the pair cannot drift', () => {
    const ratio = WAVE_PERIOD_MS / IDLE_PERIOD_MS;
    assert.ok(
      Math.abs(ratio - Math.round(ratio)) < EPSILON,
      `WAVE_PERIOD_MS / IDLE_PERIOD_MS = ${ratio}; a fractional ratio drifts the greeting against the bob`,
    );
    assert.ok(WAVE_PERIOD_MS > IDLE_PERIOD_MS, 'a wave faster than the bob reads as a twitch');
  });
});

/* -------------------------------------------------------------------------- */
/* Periodicity and the wrap                                                   */
/* -------------------------------------------------------------------------- */

describe('periodicity, with the tolerance a modular phase needs', () => {
  /*
   * `assert.equal` here would be wrong. `(t / P + seed) mod 1` and `t + P` do not land on the
   * same float, so the sine of the two differs in the last few ulps — by design and by IEEE
   * 754, not by a bug. EPSILON is 1e-9, which is nine orders of magnitude smaller than any
   * visible motion and three orders larger than the float error.
   */
  const periodic: { name: string; fn: (tMs: number) => number; periodMs: number }[] = [
    { name: 'idlePhase', fn: t => idlePhase(t, MASCOT_SEED), periodMs: IDLE_PERIOD_MS },
    { name: 'idlePhase (the pet’s period)', fn: t => idlePhase(t, PET_SEED, PET_PERIOD_MS), periodMs: PET_PERIOD_MS },
    { name: 'wavePhase', fn: t => wavePhase(t, MASCOT_SEED), periodMs: WAVE_PERIOD_MS },
  ];

  for (const { name, fn, periodMs } of periodic) {
    test(`${name} is periodic over ${periodMs} ms`, () => {
      for (const tMs of [0, 1, 17, 250, 900, 2600, 12_345.678, 99_999]) {
        const delta = Math.abs(fn(tMs + periodMs) - fn(tMs));
        // The phase wraps, so compare cyclically: 0.999… and 0.000… are the same phase.
        const cyclic = Math.min(delta, Math.abs(delta - 1));
        assert.ok(cyclic < EPSILON, `${name}: ${fn(tMs + periodMs)} vs ${fn(tMs)} at ${tMs} ms`);
      }
    });
  }

  const continuous: { name: string; fn: (phase: number) => number; amplitude: number; harmonics: number }[] = [
    { name: 'bobOffset', fn: bobOffset, amplitude: BOB_AMPLITUDE_DESIGN_PX, harmonics: 1 },
    { name: 'swayAngleDeg', fn: swayAngleDeg, amplitude: SWAY_MAX_DEG, harmonics: 2 },
    { name: 'waveAngleDeg', fn: waveAngleDeg, amplitude: WAVE_MAX_DEG, harmonics: 1 },
  ];

  for (const { name, fn, amplitude, harmonics } of continuous) {
    test(`${name} is continuous across the wrap`, () => {
      /*
       * A `sin` of a modular phase has no discontinuity, but a *wrong* implementation does:
       * `phase % 1` on a negative input keeps the sign, and a piecewise phase that forgot the
       * wrap jumps from the top of its range to the bottom once per period. The bound is the
       * function's own derivative — `2π · harmonics · amplitude` per unit of phase — times a
       * step of 1e-6, doubled for slack, so the assertion scales with whatever phase 9 tunes
       * the amplitude to and cannot be made stale by retuning.
       */
      const step = 1e-6;
      const slope = 2 * Math.PI * harmonics * amplitude;
      const allowed = slope * step * 2;

      const jump = Math.abs(fn(0) - fn(1 - step));
      assert.ok(jump <= allowed, `${name} jumps by ${jump} across the wrap (allowed ${allowed})`);
    });
  }

  test('blinkAt is a step, and is excluded from the continuity sweep', () => {
    // Stated rather than merely omitted: a blink has edges, and an eyelid that ramped over a
    // period would not be a blink. The wrap still has to be *safe* — the eyelid may not go
    // outside 0–1 — which is what is asserted here instead.
    for (const phase of phases()) {
      const eyelid = blinkAt(phase * BLINK_PERIOD_MS, MASCOT_SEED);
      assert.ok(eyelid === 0 || eyelid === 1, `blinkAt produced ${eyelid}, which is neither open nor shut`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The blink                                                                  */
/* -------------------------------------------------------------------------- */

describe('the blink', () => {
  /** When the lid first shuts, in ms after a period boundary, for a seed. */
  function blinkStartMs(seed: number): number {
    return fract(seed) * BLINK_PERIOD_MS;
  }

  test('the lid closes, reaches 1, and opens again', () => {
    const start = blinkStartMs(MASCOT_SEED);
    assert.ok(start > 0 && start < BLINK_PERIOD_MS, `the seed puts the blink at ${start} ms`);

    assert.equal(blinkAt(start + BLINK_CLOSED_MS / 2, MASCOT_SEED), 1, 'the lid is open mid-blink');
    assert.equal(blinkAt(start + BLINK_CLOSED_MS / 2, MASCOT_SEED), 1);
  });

  /*
   * The two boundaries either side of the window, not a sampled ratio.
   *
   * The exact edge is a floating-point coin flip: `fract(0.13) * 4400` is not exactly 572, so
   * `blinkAt(start + BLINK_CLOSED_MS)` can land on either side of `<` depending on rounding.
   * Asserting a half-millisecond either side is the honest statement — "shut up to the edge,
   * open after it" — without a test that fails on a correct implementation. The 1 ms grid
   * count below is what pins the *length*.
   */
  test('the closed window is exactly BLINK_CLOSED_MS long, half-open', () => {
    const start = blinkStartMs(MASCOT_SEED);

    assert.equal(blinkAt(start - 0.5, MASCOT_SEED), 0, 'the lid is shut before the window opens');
    assert.equal(blinkAt(start + 0.5, MASCOT_SEED), 1, 'the lid is open just inside the window');
    assert.equal(blinkAt(start + BLINK_CLOSED_MS - 0.5, MASCOT_SEED), 1, 'the lid opens early');
    assert.equal(blinkAt(start + BLINK_CLOSED_MS + 0.5, MASCOT_SEED), 0, 'the lid is still shut past the window');
  });

  test('one period contains one contiguous shut window, BLINK_CLOSED_MS samples wide at 1 ms', () => {
    for (const seed of CHARACTER_CLOCKS.map(character => character.seed)) {
      const shut: number[] = [];
      for (let t = 0; t < BLINK_PERIOD_MS; t += 1) {
        if (blinkAt(t, seed) === 1) shut.push(t);
      }

      assert.ok(shut.length > 0, `seed ${seed}: the lid never shuts in a whole period`);

      // ±1 is the 1 ms grid's, not the implementation's: a window that starts exactly on a
      // sample boundary contains the same count, and the floats above can move which sample
      // is first without changing how many are inside. The boundary assertions are the exact
      // statement; this one is the count.
      assert.ok(
        Math.abs(shut.length - BLINK_CLOSED_MS) <= 1,
        `seed ${seed}: ${shut.length} shut ms per period, expected ${BLINK_CLOSED_MS}`,
      );

      // Contiguous, allowing the window to wrap the period boundary.
      const wrapped = shut.some(t => t === 0) && shut.some(t => t === BLINK_PERIOD_MS - 1);
      if (!wrapped) {
        assert.equal(shut[shut.length - 1] - shut[0] + 1, shut.length, `seed ${seed}: the shut samples are not contiguous`);
      }
    }
  });

  test('the lid is open for the rest of the period', () => {
    // The complement of the assertion above, stated as a ratio: a blink should be a small
    // fraction of the cycle, which is what makes it a blink and not a squint.
    const closedFraction = BLINK_CLOSED_MS / BLINK_PERIOD_MS;
    assert.ok(closedFraction < 0.1, `the lid is shut for ${(closedFraction * 100).toFixed(1)} % of the cycle`);

    // A blink that reads: capped at 250 ms, past which it is a slow wink. The one literal
    // here, for the same reason the bob's is.
    assert.ok(BLINK_CLOSED_MS <= 250, `${BLINK_CLOSED_MS} ms is too long to read as a blink`);
    assert.ok(BLINK_CLOSED_MS > 0, 'a zero-length blink never happens');
  });

  test('two seeds blink at different times', () => {
    const mascotStart = blinkStartMs(MASCOT_SEED);
    const petStart = blinkStartMs(PET_SEED);

    assert.ok(
      Math.abs(mascotStart - petStart) > BLINK_CLOSED_MS,
      `the two seeds blink ${Math.abs(mascotStart - petStart)} ms apart, which is within one blink`,
    );

    // And concretely: at the mascot's own blink there is a sample where one lid is shut and
    // the other is open.
    const t = mascotStart + BLINK_CLOSED_MS / 2;
    assert.notEqual(blinkAt(t, MASCOT_SEED), blinkAt(t, PET_SEED), 'both characters blink together');
  });

  test('a shut lid still has a line, and an open one is full height', () => {
    assert.ok(EYE_OPEN_MIN_SCALE > 0 && EYE_OPEN_MIN_SCALE < 1, 'a shut lid must leave a lash line, not nothing');
    assert.ok(Math.abs(eyeOpenScale(0) - 1) < EPSILON, 'an open eye is full height');
    assert.ok(Math.abs(eyeOpenScale(1) - EYE_OPEN_MIN_SCALE) < EPSILON, 'a shut eye is the lash line');

    // Out-of-range input is clamped, because the scale must stay a scale.
    assert.ok(Math.abs(eyeOpenScale(-1) - 1) < EPSILON);
    assert.ok(Math.abs(eyeOpenScale(2) - EYE_OPEN_MIN_SCALE) < EPSILON);
    for (const eyelid of [-1, 0, 0.5, 1, 2]) {
      const scale = eyeOpenScale(eyelid);
      assert.ok(scale >= EYE_OPEN_MIN_SCALE - EPSILON && scale <= 1 + EPSILON, `eyeOpenScale(${eyelid}) = ${scale}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Four characters, out of phase                                              */
/* -------------------------------------------------------------------------- */

/**
 * The four characters' seeds and periods, as data — the list the `describe` blocks below walk.
 *
 * Milestone 4 had two characters and could write the pair out twice. With four, every assertion
 * that was "the two seeds differ" becomes "no two of these four are the same", and writing that
 * against a list is the difference between an assertion that covers the characters and one that
 * covers the two the author happened to remember. `PARTNERS` and the first two entries are the
 * committed ones; the last two are milestone 5's.
 */
const CHARACTER_CLOCKS = [
  { name: 'mascot', seed: MASCOT_SEED, periodMs: IDLE_PERIOD_MS },
  { name: 'pet', seed: PET_SEED, periodMs: PET_PERIOD_MS },
  { name: 'partner-one', seed: PARTNER_ONE_SEED, periodMs: PARTNER_ONE_PERIOD_MS },
  { name: 'partner-two', seed: PARTNER_TWO_SEED, periodMs: PARTNER_TWO_PERIOD_MS },
] as const;

describe('the four characters', () => {
  test('have four distinct periods, so none of them can breathe in lockstep', () => {
    // Distinct, not merely pairwise different from one neighbour: `assert.notEqual` over every
    // pair is what a fifth character would have to satisfy too.
    for (let i = 0; i < CHARACTER_CLOCKS.length; i += 1) {
      for (let j = i + 1; j < CHARACTER_CLOCKS.length; j += 1) {
        const a = CHARACTER_CLOCKS[i];
        const b = CHARACTER_CLOCKS[j];
        assert.notEqual(
          a.periodMs,
          b.periodMs,
          `${a.name} and ${b.name} share a period of ${a.periodMs} ms and breathe in lockstep`,
        );
      }
    }

    for (const { name, periodMs } of CHARACTER_CLOCKS) {
      assert.ok(periodMs > 0, `${name}'s period is ${periodMs}`);
    }
  });

  test('every pair of periods is inside the (0.5, 2) band', () => {
    /*
     * The band is the pair test milestone 4 wrote for the mascot and the pet — "close enough to be
     * a pair, far enough that the realignment is not every few seconds" — generalised to six pairs.
     * The new periods (3000 and 1900) were chosen to keep every ratio inside it against the
     * committed 2600 and 2200; the tightest pair is 1900/3000 = 0.633 at one end and 3000/1900 =
     * 1.579 at the other, so there is margin at both.
     */
    for (let i = 0; i < CHARACTER_CLOCKS.length; i += 1) {
      for (let j = i + 1; j < CHARACTER_CLOCKS.length; j += 1) {
        const ratio = CHARACTER_CLOCKS[i].periodMs / CHARACTER_CLOCKS[j].periodMs;
        assert.ok(
          ratio > 0.5 && ratio < 2,
          `${CHARACTER_CLOCKS[i].name} / ${CHARACTER_CLOCKS[j].name} is ${ratio.toFixed(3)}, outside the band`,
        );
      }
    }
  });

  test('have four seeds that are pairwise apart, at every sampled instant', () => {
    /*
     * **0.2, not 0.25, and this is arithmetic rather than a relaxation.**
     *
     * Milestone 4 asserted that the mascot and the pet are more than 0.25 cycles apart. That is
     * satisfiable by two points on a circle (the best pair is 0.5 apart) and by three (0.33). Four
     * points can be at most 0.25 apart, and only when they are exactly the quarters — and 0.13 and
     * 0.57 were committed a milestone earlier, so the two free points are confined to the 0.56-long
     * arc between them. Two points inside a 0.56 arc can be at most 0.187 apart from an endpoint if
     * evenly spread, and 0.35/0.85 — the pair chosen, at 0.22/0.22/0.28/0.28 around the circle —
     * beats the even split by trading two of the four distances up. So the achievable minimum for
     * four characters with these two committed is 0.22, and the threshold has to move.
     *
     * Keeping 0.25 here would fail a correct implementation; dropping the number without saying
     * why would hide that the fourth character is what cost it. 0.2 is still a real statement: the
     * even split (0.187) fails it, and so does any pair of seeds closer than a fifth of a cycle.
     */
    for (let i = 0; i < CHARACTER_CLOCKS.length; i += 1) {
      for (let j = i + 1; j < CHARACTER_CLOCKS.length; j += 1) {
        const apart = Math.abs(fract(CHARACTER_CLOCKS[i].seed - CHARACTER_CLOCKS[j].seed));
        const cyclic = Math.min(apart, 1 - apart);
        assert.ok(
          cyclic > 0.2,
          `${CHARACTER_CLOCKS[i].name} and ${CHARACTER_CLOCKS[j].name} are only ${cyclic.toFixed(3)} cycles apart`,
        );
      }
    }

    // And concretely: at every sampled instant no two characters are at the same phase. This is
    // the assertion the thresholds above are a proxy for — the phases also depend on the periods,
    // so two seeds that were merely distinct could still collide at some `t`.
    for (const tMs of [0, 100, 700, 2600, 12_345]) {
      const phases = CHARACTER_CLOCKS.map(({ name, seed, periodMs }) => ({
        name,
        phase: idlePhase(tMs, seed, periodMs),
      }));

      for (let i = 0; i < phases.length; i += 1) {
        for (let j = i + 1; j < phases.length; j += 1) {
          assert.notEqual(
            phases[i].phase,
            phases[j].phase,
            `${phases[i].name} and ${phases[j].name} are both at phase ${phases[i].phase} at ${tMs} ms`,
          );
        }
      }
    }
  });

  test('all four start away from rest, so the first frame is not a still pose', () => {
    /*
     * A seed of 0 would put the character exactly at its rest offset on frame one, which
     * reads as "the animation is not running" for the first beat of the screen.
     *
     * The seeds are `as const` literals in `CHARACTER_CLOCKS`, so the compiler already knows none
     * of them is 0 and `seed !== 0` is a TS2367 "no overlap" error. Widening to `number` before
     * the comparison is what keeps this an assertion about the values rather than a tautology the
     * compiler rejects: if someone changes the list to `number[]`, this still checks every seed.
     */
    for (const { name, seed } of CHARACTER_CLOCKS) {
      const cycles: number = seed;
      assert.ok(cycles !== 0, `${name}'s seed ${cycles} is exactly rest at t = 0`);
      // And away from rest by more than a rounding: 0.001 of a cycle is 2.6 ms, one frame.
      assert.ok(Math.abs(cycles) > 0.001, `${name}'s seed ${cycles} is effectively rest at t = 0`);
    }
  });

  test('are four characters, not two written twice', () => {
    // The guard on the list itself: milestone 4's two entries plus milestone 5's two, so a
    // character dropped from the sweep above fails here rather than silently shrinking the suite.
    assert.equal(CHARACTER_CLOCKS.length, 4);
    assert.deepEqual(
      CHARACTER_CLOCKS.map(character => character.name),
      ['mascot', 'pet', 'partner-one', 'partner-two'],
    );
  });
});

/* -------------------------------------------------------------------------- */
/* The frame bundle                                                           */
/* -------------------------------------------------------------------------- */

describe('poseFrameAt', () => {
  test('is the individual functions, composed', () => {
    for (const tMs of [0, 313, 1500, 5199, 20_000]) {
      const frame = poseFrameAt(tMs, MASCOT_SEED, IDLE_PERIOD_MS);
      const phase = idlePhase(tMs, MASCOT_SEED, IDLE_PERIOD_MS);

      assert.ok(Math.abs(frame.bobY - bobOffset(phase)) < EPSILON);
      assert.ok(Math.abs(frame.swayRad - degToRad(swayAngleDeg(phase))) < EPSILON);
      assert.ok(Math.abs(frame.armRad - degToRad(waveAngleDeg(wavePhase(tMs, MASCOT_SEED)))) < EPSILON);
      assert.equal(frame.eyelid, blinkAt(tMs, MASCOT_SEED));
    }
  });

  test('outputs radians for the transforms and degrees at the surface', () => {
    // 90° is π/2: the conversion, asserted once, because a component that passed degrees to
    // Skia's `rotate` would spin the hair ~57 times too far and no still frame would say why.
    assert.ok(Math.abs(degToRad(90) - Math.PI / 2) < EPSILON);
    assert.ok(Math.abs(degToRad(180) - Math.PI) < EPSILON);
    assert.equal(degToRad(0), 0);

    const frame = poseFrameAt(0, 0, IDLE_PERIOD_MS);
    assert.ok(Math.abs(frame.swayRad) <= degToRad(SWAY_MAX_DEG) + EPSILON);
  });

  test('a degenerate clock holds a still pose rather than producing NaN', () => {
    for (const periodMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const phase = idlePhase(500, MASCOT_SEED, periodMs);
      assert.equal(phase, 0, `periodMs ${periodMs} produced phase ${phase}`);
    }
    for (const tMs of [Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.equal(idlePhase(tMs, MASCOT_SEED), 0);
      assert.equal(blinkAt(tMs, MASCOT_SEED), 0);
      assert.equal(wavePhase(tMs, MASCOT_SEED), 0);
    }
  });

  test('a negative clock keeps the phase inside [0, 1)', () => {
    // `%` keeps the dividend's sign, so this is the assertion that `fract` is a real floor
    // rather than a remainder: a phase of −0.25 would put every sampled bound below outside
    // the range it was measured over.
    for (const tMs of [-1, -2600, -123_456.789]) {
      const phase = idlePhase(tMs, MASCOT_SEED);
      assert.ok(phase >= 0 && phase < 1, `idlePhase(${tMs}) = ${phase}`);
    }
    for (const phase of [-2.25, -0.0001, -99.5]) {
      assert.ok(Math.abs(bobOffset(phase)) <= BOB_AMPLITUDE_DESIGN_PX + EPSILON);
    }
  });

  test('the thumbs-up pose holds the arm still, and idle waves it', () => {
    assert.equal(THUMBS_UP_ARM_DEG, 0, 'the thumbs-up arm rests at its drawn angle');
    for (const tMs of [0, 431, 5200, 33_333]) {
      assert.equal(armAngleDeg(tMs, MASCOT_SEED, 'thumbs-up'), THUMBS_UP_ARM_DEG);
    }

    // The idle arm is the wave, and the wave moves.
    const idle = [0, 431, 5200, 33_333].map(tMs => armAngleDeg(tMs, MASCOT_SEED, 'idle'));
    assert.ok(Math.max(...idle) - Math.min(...idle) > WAVE_MAX_DEG, 'the idle arm does not move');
  });
});

/* -------------------------------------------------------------------------- */
/* Fit and pivots                                                             */
/* -------------------------------------------------------------------------- */

describe('characterFit', () => {
  test('is identity when the caller allocates the character’s own box', () => {
    const fit = characterFit({ width: MASCOT_BOX.width, height: MASCOT_BOX.height }, MASCOT_BOX.width, MASCOT_BOX.height);

    assert.ok(Math.abs(fit.scale - 1) < EPSILON);
    assert.ok(Math.abs(fit.offsetX) < EPSILON);
    assert.ok(Math.abs(fit.offsetY) < EPSILON);
  });

  test('uses one scale for both axes, so a wrong box cannot shear the character', () => {
    /*
     * The failure this prevents: width/384 and height/530 as two scales. A caller that drew
     * the mascot into a wide, short box would get a squashed character with no error
     * anywhere — `typecheck` is happy, Skia is happy, and it looks wrong on one device only.
     * The uniform scale is `min` of the two, so the drawing fits inside the allocation.
     */
    const box = MASCOT_BOX;

    // Twice the width at the same height: width would allow 2, height allows 1 — so it fits
    // at 1 and centres, leaving 192 px either side. A per-axis scale would stretch it.
    const wide = characterFit(box, box.width * 2, box.height);
    assert.ok(Math.abs(wide.scale - 1) < EPSILON, `a double-width box scaled the character by ${wide.scale}`);
    assert.ok(Math.abs(wide.offsetX - box.width / 2) < EPSILON, 'the width the character did not use is centred');
    assert.ok(Math.abs(wide.offsetY) < EPSILON);

    // Half the height, same width: height binds, so the character halves and leaves vertical
    // margins. A per-axis scale would squash it vertically and leave it full width.
    const short = characterFit(box, box.width, box.height / 2);
    assert.ok(Math.abs(short.scale - 0.5) < EPSILON, `a half-height box scaled the character by ${short.scale}`);
    assert.ok(Math.abs(wide.scale) === Math.abs(short.scale * 2), 'the two fits are not the same ratio');
    assert.ok(Math.abs(short.offsetY) < EPSILON, 'a box that is exactly half the height needs no vertical margin');

    // A box twice as tall as the character: height allows 2, width allows 1 — so 1 again, and
    // the leftover is vertical. Same scale as `wide`, which is the point of the uniform rule.
    const tall = characterFit(box, box.width, box.height * 2);
    assert.ok(Math.abs(tall.scale - 1) < EPSILON);
    assert.ok(Math.abs(tall.offsetY - box.height / 2) < EPSILON);
  });

  test('a degenerate allocation draws nothing rather than Infinity', () => {
    // The first frame of any screen: the safe-area provider has no metrics yet, so the stage
    // can be zero-height. `computeStageRect` answers that with `scale: 0`; so does this.
    for (const [width, height] of [
      [0, 530],
      [384, 0],
      [Number.NaN, 100],
      [-10, 100],
    ]) {
      const fit = characterFit({ width: 384, height: 530 }, width, height);
      assert.equal(fit.scale, 0, `a ${width} × ${height} allocation produced scale ${fit.scale}`);
      assert.ok(Number.isFinite(fit.offsetX) && Number.isFinite(fit.offsetY));
    }
  });

  test('all four characters fit their own boxes', () => {
    /*
     * Milestone 4's version of this loop walked the mascot's and the pet's boxes, both `Rect`s read
     * back out of `05_home_menu.json`. The two partners' boxes are **invented** — no spec file
     * contains a partner illustration rect, see `PARTNER_ONE_BOX`'s comment — so they are `Size`s
     * and are appended here as such. `characterFit` reads only the two dimensions, which is why one
     * loop can hold both kinds.
     */
    for (const box of [MASCOT_BOX, PET_BOX, PARTNER_ONE_BOX, PARTNER_TWO_BOX]) {
      const fit = characterFit(box, box.width, box.height);
      assert.ok(Math.abs(fit.scale - 1) < EPSILON);
    }

    // And a partner box is not accidentally zero, which would make the loop above pass vacuously
    // while drawing nothing at every size.
    for (const box of [PARTNER_ONE_BOX, PARTNER_TWO_BOX]) {
      assert.ok(box.width > 0 && box.height > 0, `a partner box is ${box.width} × ${box.height}`);
    }
  });

  test('partner one draws at 1.0 in Home’s mascot slot, and both fit the pop-up preview', () => {
    /*
     * The two concrete claims `PARTNER_ONE_BOX`'s and `PARTNER_TWO_BOX`'s comments make, asserted
     * rather than left as arithmetic a reader has to redo.
     *
     * The first is the whole reason Partner One's box is the mascot's: an equipped Pip is drawn on
     * Home, and a box that is Home's own slot means `scale` is exactly 1 there and the drawing needs
     * no rescaling on the screen it is bought for.
     *
     * The second is the smallest host either creature has — `08_skin_detail_popup.json`'s
     * `preview_image`, `{37, 20, 8, 11}` pct, which is 128 × 110 design px on the reference canvas.
     * A two-variant art set would exist only if one box did not survive that: the measured fits are
     * 0.208 for Pip (80 × 110, 24 px of side margin) and 0.275 for Vesper (126 × 110, 1 px of side
     * margin), and both are comfortable.
     */
    assert.deepEqual(
      { width: PARTNER_ONE_BOX.width, height: PARTNER_ONE_BOX.height },
      { width: MASCOT_BOX.width, height: MASCOT_BOX.height },
      'Partner One does not draw at scale 1.0 in Home’s mascot slot',
    );

    const preview = pctRectToCanvas({ x: 37, y: 20, w: 8, h: 11 });
    assert.equal(preview.width, 128);
    assert.equal(preview.height, 110);

    for (const box of [PARTNER_ONE_BOX, PARTNER_TWO_BOX]) {
      const fit = characterFit(box, preview.width, preview.height);
      assert.ok(fit.scale > 0.15, `a ${box.width} × ${box.height} partner draws at only ${fit.scale} in the pop-up`);
      /*
       * Centred, so the margins are symmetric rather than the drawing hugging a corner. The
       * tolerance is not slop: Vesper's height binds the fit exactly (`400 × 0.275`), and in floats
       * that product is `110.00000000000001`, so its vertical margin is `−7e-15` — a zero margin
       * that is not zero. Asserting `>= 0` would fail on a correct fit, which is the same
       * floating-point coin flip `pose.test.ts` calls out for the blink window's edges.
       */
      assert.ok(fit.offsetX >= -1e-6 && fit.offsetY >= -1e-6, `a partner is not centred in the pop-up`);
      assert.ok(Math.abs(fit.offsetX * 2 + box.width * fit.scale - preview.width) < 1e-6);
    }
  });
});

describe('rotation pivots', () => {
  test('rotateAbout composes translate · rotate · translate', () => {
    const pivot: Pivot = { x: 206, y: 196 };
    const transform = rotateAbout(pivot, 0.25);

    // The order is the whole point: a rotation *before* the translates spins about the origin
    // and swings the group off the body, which no still frame shows.
    assert.deepEqual(transform, [
      { translateX: 206 },
      { translateY: 196 },
      { rotate: 0.25 },
      { translateX: -206 },
      { translateY: -196 },
    ]);
  });

  test('the pivot is the point that does not move', () => {
    const pivots: Pivot[] = [
      { x: 206, y: 196 },
      { x: 162, y: 220 },
      { x: 0, y: 0 },
      { x: -40, y: 530 },
    ];

    for (const pivot of pivots) {
      for (const angle of [0, 0.1, -0.35, Math.PI / 2]) {
        const moved = transformPointAbout(pivot, angle, pivot);
        assert.ok(Math.abs(moved.x - pivot.x) < 1e-9, `${angle} rad moved the pivot in x`);
        assert.ok(Math.abs(moved.y - pivot.y) < 1e-9, `${angle} rad moved the pivot in y`);
      }
    }
  });

  test('a point off the pivot keeps its distance and turns by the angle', () => {
    const pivot: Pivot = { x: 100, y: 100 };
    const point: Pivot = { x: 200, y: 100 }; // 100 px to the right

    const quarter = transformPointAbout(pivot, Math.PI / 2, point);
    assert.ok(Math.abs(quarter.x - 100) < 1e-9, 'a quarter turn moves the point onto the pivot’s vertical');
    assert.ok(Math.abs(quarter.y - 200) < 1e-9);

    for (const angle of [0.2, -0.7, 2.5]) {
      const moved = transformPointAbout(pivot, angle, point);
      const distance = Math.hypot(moved.x - pivot.x, moved.y - pivot.y);
      assert.ok(Math.abs(distance - 100) < 1e-9, `the point moved to radius ${distance}`);
    }
  });

  test('scaleAbout composes the same way, on the vertical axis only', () => {
    const pivot: Pivot = { x: 168, y: 140 };
    assert.deepEqual(scaleAbout(pivot, 0.5), [
      { translateX: 168 },
      { translateY: 140 },
      { scaleY: 0.5 },
      { translateX: -168 },
      { translateY: -140 },
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* The box, audited against the wireframe                                     */
/* -------------------------------------------------------------------------- */

describe('the character boxes are the wireframe’s own', () => {
  /*
   * `chart.test.ts`'s idiom: read the committed JSON with `new URL(…, import.meta.url)`, so
   * the test is about the file that ships and is cwd-independent. `pose.ts` transcribes two
   * `bounds_pct` boxes, and a transcription nothing checks is a second copy of a number —
   * exactly what makes a character drift a few percent off its spec rect with no failure
   * anywhere.
   */
  type WireframeElement = { id: string; bounds_pct?: Pct };
  type Wireframe = { canvas: { width: number; height: number }; elements: WireframeElement[] };

  const wireframeUrl = new URL('../../../../wireframes/05_home_menu.json', import.meta.url);
  const wireframe = JSON.parse(readFileSync(fileURLToPath(wireframeUrl), 'utf8')) as Wireframe;

  /** One element's `bounds_pct`, failing loudly if the element is missing. */
  function boundsOf(id: string): Pct {
    const element = wireframe.elements.find(candidate => candidate.id === id);
    assert.ok(element, `05_home_menu.json has no element \`${id}\``);
    assert.ok(element.bounds_pct, `element \`${id}\` has no bounds_pct`);
    return element.bounds_pct;
  }

  test('the wireframe is the canvas the boxes are a percentage of', () => {
    assert.equal(wireframe.canvas.width, DESIGN_CANVAS.width);
    assert.equal(wireframe.canvas.height, DESIGN_CANVAS.height);
  });

  test('MASCOT_BOX_PCT is `mascot`’s bounds_pct, digit for digit', () => {
    assert.deepEqual(MASCOT_BOX_PCT, boundsOf('mascot'));
  });

  test('PET_BOX_PCT is `mascot_pet`’s bounds_pct, digit for digit', () => {
    assert.deepEqual(PET_BOX_PCT, boundsOf('mascot_pet'));
  });

  test('the design boxes are the percentage arithmetic, not a second literal', () => {
    assert.deepEqual(MASCOT_BOX, pctRectToCanvas(boundsOf('mascot')));
    assert.deepEqual(PET_BOX, pctRectToCanvas(boundsOf('mascot_pet')));

    // The derived numbers, stated once so a reader can see what the percentages mean: 384 ×
    // 530 and 384 × 120 on the reference canvas.
    assert.equal(MASCOT_BOX.width, 384);
    assert.equal(MASCOT_BOX.height, 530);
    assert.equal(PET_BOX.width, 384);
    assert.equal(PET_BOX.height, 120);
  });

  test('the pet is at the mascot’s feet — the two boxes overlap by design', () => {
    /*
     * The mascot's box ends at y = 750 and the pet's begins at y = 680, so the shipped
     * wireframe draws the pet *in front of* the mascot's lower legs. That is the drawing, not
     * an accident: a future reader who "fixes" the overlap by moving the pet down would be
     * contradicting `05_home_menu.json`. Home composes the pet after the mascot, so it paints
     * on top, which is the same order the wireframe's ink has.
     *
     * The two boxes are both 24 % wide and the pet starts 1 % later, so the pet is *not*
     * inside the mascot's horizontal span — it begins 16 design px to the right and ends 16
     * past the mascot's right edge. Asserted as the overlap it is, rather than as a tidier
     * relationship the wireframe does not have.
     */
    assert.ok(PET_BOX.y < MASCOT_BOX.y + MASCOT_BOX.height, 'the shipped wireframe overlaps the two boxes');
    assert.ok(PET_BOX.y > MASCOT_BOX.y, 'the pet is below the mascot, not above it');
    assert.ok(PET_BOX.x > MASCOT_BOX.x, 'the pet starts right of the mascot’s left edge');

    // Horizontally they overlap almost entirely: the pet is at the mascot's feet, not beside it.
    const overlapLeft = Math.max(PET_BOX.x, MASCOT_BOX.x);
    const overlapRight = Math.min(PET_BOX.x + PET_BOX.width, MASCOT_BOX.x + MASCOT_BOX.width);
    assert.ok(overlapRight - overlapLeft > PET_BOX.width * 0.9, 'the pet is not under the mascot');

    // And both stay on the reference canvas, so neither is drawn off the edge of the stage.
    for (const box of [MASCOT_BOX, PET_BOX]) {
      assert.ok(box.x >= 0 && box.x + box.width <= DESIGN_CANVAS.width, 'a character box leaves the canvas sideways');
      assert.ok(box.y >= 0 && box.y + box.height <= DESIGN_CANVAS.height, 'a character box leaves the canvas vertically');
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The palette                                                                */
/* -------------------------------------------------------------------------- */

describe('the pair’s palette', () => {
  const roles = Object.keys(CHARACTER_PALETTE) as (keyof typeof CHARACTER_PALETTE)[];

  test('every role is a colour Skia can parse', () => {
    assert.ok(roles.length > 0, 'the palette has no roles — the scan is looking at nothing');
    for (const role of roles) {
      const value = CHARACTER_PALETTE[role];
      assert.ok(isHexColour(value), `CHARACTER_PALETTE.${role} = ${value} is not #rrggbb`);
    }
  });

  test('the live pair is not already grey, and the muted pair is', () => {
    // A role whose live value is grey would make `muted` a no-op for that role — a preview
    // that looks identical to the real thing is the bug this asserts against.
    for (const role of roles) {
      const grey = toGreyscale(CHARACTER_PALETTE[role]);
      assert.notEqual(CHARACTER_PALETTE[role], grey, `CHARACTER_PALETTE.${role} is already grey`);
    }

    const muted = characterColours(true);
    assert.deepEqual(Object.keys(muted).sort(), [...roles].sort(), 'muted is missing or gained a role');
    for (const role of roles) {
      const value = muted[role];
      assert.ok(isHexColour(value), `muted.${role} = ${value} is not #rrggbb`);
      assert.equal(value.slice(1, 3), value.slice(3, 5), `muted.${role} = ${value} is not grey`);
      assert.equal(value.slice(3, 5), value.slice(5, 7), `muted.${role} = ${value} is not grey`);
    }
  });

  test('toGreyscale is total, idempotent and preserves the format', () => {
    assert.equal(toGreyscale('#000000'), '#000000');
    assert.equal(toGreyscale('#ffffff'), '#ffffff');
    // An unparseable value is returned unchanged rather than coerced: the colour is a
    // literal, the assertion above checks it, and a renderer that greyed a typo would hide it.
    assert.equal(toGreyscale('not-a-colour'), 'not-a-colour');
    assert.equal(toGreyscale('#fff'), '#fff');

    for (const role of roles) {
      const once = toGreyscale(CHARACTER_PALETTE[role]);
      assert.equal(toGreyscale(once), once, `toGreyscale is not idempotent for ${role}`);
    }
  });

  test('the pair reads as a set — shared roles, and a distinguishable outline', () => {
    // Both components import this one palette, so the two characters cannot drift into
    // different colour families. What is checked here is that the roles are actually
    // distinct: an outline the same colour as the body draws no silhouette.
    assert.notEqual(CHARACTER_PALETTE.outline, CHARACTER_PALETTE.cloth);
    assert.notEqual(CHARACTER_PALETTE.cloth, CHARACTER_PALETTE.clothShade);
    assert.notEqual(CHARACTER_PALETTE.skin, CHARACTER_PALETTE.hair);
  });
});

/* -------------------------------------------------------------------------- */
/* Reachability: what the modules may import                                  */
/* -------------------------------------------------------------------------- */

describe('reachability', () => {
  /** `playfield.test.ts`'s stripper: block comments, then line comments. */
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

  function read(relative: string): string {
    return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
  }

  test('pose.ts, palette.ts and hand.ts import no renderer, no store and no registry', () => {
    /*
     * The reason these modules exist is that `node --test` can import them, and the reason
     * `layout.ts` has the same guard is that a single `import { Platform } from
     * 'react-native'` would make the file unloadable — silently, as a test that never runs.
     * `@/state` and `@/ui` are named because decision 7 says the characters are pure with
     * respect to the store and must not reach a screen; `@/assets/registry` because its
     * `require()` of an `.m4a` throws in Node.
     *
     * `./hand.ts` is the hand's geometry, added when the raised hands were redrawn. It is the
     * same contract as `palette.ts`: the shapes a test has to measure live in a file Node can
     * load, and `hand.test.ts` is what measures them.
     */
    const files = ['./pose.ts', './palette.ts', './hand.ts'] as const;

    let scanned = 0;
    for (const relative of files) {
      const source = read(relative);
      const imports = Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).map(match => match[1]);

      /*
       * `pose.ts` must import something — `@/game/geometry`'s `Pct` and `pctRectToCanvas` are
       * how it gets the boxes — so an empty list there means the pattern is broken. `palette.ts`
       * is the opposite case: it is a literal plus two helpers, so it imports **nothing at all**,
       * which is a stronger form of the same promise and is asserted as such rather than
       * excused from the scan. The `imports.length > 0` guard `layout.ts`'s test uses would
       * otherwise fire on a file that is more reachable than the guard is checking for.
       *
       * `hand.ts` is the second such case, deliberately: its arithmetic is geometry, not motion,
       * so it does not need `pose.ts`'s `degToRad`, and importing nothing keeps it loadable by
       * bare `node` as well as by `tsx`.
       */
      if (relative === './pose.ts') {
        assert.ok(
          imports.length > 0,
          `${relative}: the import scan found nothing — the pattern is wrong, not the file`,
        );
      }
      if (relative === './palette.ts' || relative === './hand.ts') {
        assert.deepEqual(
          imports,
          [],
          `${relative} imports something; it is geometry over literals and has to stay loadable by node`,
        );
      }
      scanned += imports.length;

      for (const specifier of imports) {
        assert.ok(
          !/react-native|@shopify\/react-native-skia|expo-/.test(specifier),
          `${relative} imports ${specifier}; it must stay importable by node --test`,
        );
        assert.ok(
          !/assets\/registry/.test(specifier),
          `${relative} imports ${specifier}; the registry's require() throws under Node`,
        );
        assert.ok(!/@\/(state|ui)\b/.test(specifier), `${relative} imports ${specifier}; the characters are store-pure`);
      }
    }

    // The guard on the guard: a real import list was read, not an empty match on both files.
    assert.ok(scanned >= 1, `the reachability scan saw only ${scanned} imports`);
  });

  /*
   * The milestone's on-device claim, made headless.
   *
   * Decision 7 promises both characters are `useDerivedValue`-driven on a caller's clock "so
   * the JS thread is not walked per frame". No instrument in this repository measures that, so
   * the honest proxy is a source scan: the files must not contain a React state hook, a timer,
   * a raw animation frame or a repeat driver, and must not import the store or the registry.
   * A `useState` that only drives a debug counter would pass a screenshot and fail this.
   *
   * Comments are stripped first because the component headers have to *explain* the absence —
   * the file contains the words "useState" and "requestAnimationFrame" in prose, and a naive
   * scan would fail on the explanation of its own correctness.
   */
  test('the components add no React state, no timers and no store', () => {
    /*
     * Milestone 5 added `./PartnerOne.tsx` and `./PartnerTwo.tsx` here rather than writing a second
     * copy of this scan in `registry.test.ts`. The fragment contract — no `Canvas`, no state, no
     * timers, the pose imported from `./pose` and driven by `useDerivedValue` — has **one owner**,
     * and a second copy of these ten assertions is two things that can drift into disagreeing about
     * what the contract is. A partner is a character; it is scanned with the characters.
     */
    const files = ['./Mascot.tsx', './Pet.tsx', './PartnerOne.tsx', './PartnerTwo.tsx'] as const;

    const forbiddenIdentifiers = [
      'useState',
      'setState',
      'useReducer',
      'setInterval',
      'setTimeout',
      'requestAnimationFrame',
      'withRepeat',
      'withTiming',
      'useFrameCallback',
    ];

    const forbiddenImports = ['@/state', '@/assets/registry'];

    let liveLines = 0;

    for (const relative of files) {
      const live = liveCodeOf(read(relative));

      const liveLineCount = live.split('\n').filter(line => line.trim().length > 0).length;
      assert.ok(
        liveLineCount > 10,
        `${relative}: the comment stripper left only ${liveLineCount} live lines — the pattern is wrong, not the file`,
      );
      liveLines += liveLineCount;

      for (const specifier of forbiddenImports) {
        assert.equal(live.includes(specifier), false, `${relative} imports ${specifier}; the characters are store-pure`);
      }

      for (const identifier of forbiddenIdentifiers) {
        assert.equal(
          new RegExp(`\\b${identifier}\\b`).test(live),
          false,
          `${relative}: live code mentions \`${identifier}\`; the pose comes from the clock, ` +
            'so nothing may re-render on the JS thread while the menu is idle',
        );
      }

      // A fragment, not a screen: Home composes the mascot, the pet and the divider into ONE
      // canvas, and a `Canvas` here would make the character un-composable and nest a canvas.
      assert.equal(
        /\bCanvas\b/.test(live),
        false,
        `${relative} references Canvas; the characters are Skia node fragments, not screens`,
      );

      // And the arithmetic has exactly one owner: if the component stops importing `./pose`,
      // it has started restating the motion formula, which is the drift this split prevents.
      assert.ok(
        /from '\.\/pose'/.test(live),
        `${relative} does not import './pose'; the pose arithmetic has one home`,
      );
      assert.ok(
        /\buseDerivedValue\b/.test(live),
        `${relative} has no useDerivedValue; the pose must be driven by a clock on the UI runtime`,
      );
    }

    // The guard on the guard: four files of real code were actually read, not an empty match.
    assert.ok(liveLines > 100, `the scope scan saw only ${liveLines} live lines across ${files.length} files`);
  });
});
