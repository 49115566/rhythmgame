/**
 * The burst arithmetic — phase 9, milestone 2.
 *
 * `bursts.ts` is pure and `EffectsLayer.tsx` cannot be imported by a Node test (Skia throws at
 * import time without its native module, and React Native with it), so this file is the
 * milestone's whole machine-checkable surface. What it can honestly prove is the class of thing
 * that is invisible in a diff and obvious on a phone:
 *
 * 1. **The window has two ends and both are closed.** A burst before its instant, at `atMs`, just
 *    inside, at the far edge and far past it — because "a mark that never expires" and "a mark that
 *    is invisible on its first frame" are both one off-by-one away from the shipped version.
 * 2. **The ring is bounded by the ring it sits in.** Every type × tier is asserted against
 *    `hitRadiusPxFor` from `@/game/tuning`, not against a literal, so a burst cannot silently
 *    out-grow the target it is feedback for.
 * 3. **The table drops the oldest, never the newest.** A spawn into a full array replaces the
 *    front; thirty spawns keep exactly the last `BURST_SLOTS` and report exactly the count
 *    displaced. A table that grew instead would be a leak, and one that dropped the newest would
 *    be feedback that never appears.
 * 4. **A stalled clock draws nothing.** `NaN` in every ramp and every predicate.
 *
 * Plus the part no arithmetic test in this repository skips: the **constants are asserted**, so a
 * build turn that halves the lifetime has to change a test whose name says what it measures
 * rather than quietly shrinking the window.
 *
 * # The source scan, and why the layer is in it
 *
 * `EffectsLayer.tsx` is the one half of this milestone nothing can import, so the two failure
 * modes decision 1 names are checked as text: **no `useFrameCallback`** (a second time source
 * beside the clock) and **no asset decode of its own** (`useImage(` — the layer draws plain
 * `Circle` nodes, so a burst costs no second PNG decode). The scan strips comments first with the
 * `playfield.test.ts` stripper: this file's and the layer's headers *discuss* the very strings
 * asserted absent, so a raw scan would find them in prose.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { NOTE_TYPES } from '@/assets/types';
import { hitRadiusPxFor } from '@/game/tuning';
import { JUDGEMENTS, type Judgement, type NoteInstance } from '@/game/types';
import {
  BURST_COLOUR,
  BURST_LIFETIME_MS,
  BURST_PEAK_RADIUS_PX,
  BURST_RING_FRACTION,
  BURST_RING_STROKE_PX,
  BURST_SLOTS,
  BURST_SPARK_RADIUS_PX,
  BURST_SPARK_REACH,
  BURST_SPARKS,
  BURST_TIER_MULTIPLIER,
  burstFor,
  burstIsLive,
  burstOpacity,
  burstPeakRadiusPx,
  burstProgress,
  burstRadiusPx,
  burstSeedFor,
  sparkAngleRad,
  sparkOffset,
  sparkRadiusPx,
  spawnBurst,
  type Burst,
  type HitJudgement,
} from '@/render/effects/bursts';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** A minimal resolved note, as `song.ts` hands one to the judge and the renderer. */
function noteAt(index: number, type: NoteInstance['type'] = 'tap'): NoteInstance {
  const target = { x: 400 + index, y: 500 - index };
  return {
    index,
    timeMs: 1000 * (index + 1),
    lane: 'lowerLeft',
    type,
    geometry: { from: { x: 0, y: 0 }, to: target, laneId: 'left' } as unknown as NoteInstance['geometry'],
    target,
  };
}

/**
 * The burst a note at `atMs` produces, or a failure — every test below starts from a real one.
 *
 * `index` defaults to 3 and is a parameter because the seed comes from it: two fixtures with one
 * index are one star, which is exactly what the "two notes do not draw the same spray" test below
 * exists to rule out.
 */
function burstAt(
  atMs: number,
  type: NoteInstance['type'] = 'tap',
  judgement: HitJudgement = 'perfect',
  index = 3,
): Burst {
  const burst = burstFor(noteAt(index, type), judgement, atMs);
  assert.notEqual(burst, null, `burstFor refused a ${judgement} ${type}, which is a hit`);
  return burst as Burst;
}

/** The peak the ring reaches for `type` × `judgement`, as the layer would draw it. */
function peakFor(type: NoteInstance['type'], judgement: HitJudgement): number {
  return burstPeakRadiusPx(burstAt(0, type, judgement));
}

/* -------------------------------------------------------------------------- */
/* 1. The constants, asserted so a change has to be deliberate                */
/* -------------------------------------------------------------------------- */

describe('the constants are facts with reasons, not defaults', () => {
  test('the slot table is 24 — six times the measured worst-case concurrency of 4', () => {
    // The plan sets this from a number rather than a guess: no shipped Expert chart has more than
    // four notes inside one lifetime window. The assertion is here so halving it to 12 is a change
    // to a test whose name states the ratio, rather than a one-character diff.
    assert.equal(BURST_SLOTS, 24);
    assert.ok(BURST_SLOTS >= 4 * 6, `${BURST_SLOTS} slots is under six times the worst real case of 4`);
  });

  test('the lifetime is under two beats at 168 BPM', () => {
    // 168 BPM → 60_000 / 168 = 357.14 ms per beat, so two beats is 714.3 ms. A burst has to be
    // gone before the next note in the same lane can reach the same target.
    const beatMs = 60_000 / 168;
    assert.equal(BURST_LIFETIME_MS, 420);
    assert.ok(BURST_LIFETIME_MS < 2 * beatMs, `${BURST_LIFETIME_MS} ms is two beats or more at 168 BPM`);
    assert.ok(BURST_LIFETIME_MS > beatMs, `${BURST_LIFETIME_MS} ms is under one beat, so a burst would flicker`);
  });

  test('five sparks, and a ring that stays inside its own target', () => {
    assert.equal(BURST_SPARKS, 5);
    assert.ok(BURST_RING_FRACTION > 0 && BURST_RING_FRACTION < 1, 'the ring may not reach or exceed the target radius');
    assert.ok(BURST_RING_STROKE_PX > 0 && BURST_SPARK_RADIUS_PX > 0, 'a zero-width mark is a missing mark');
    assert.ok(BURST_SPARK_REACH > 1, 'sparks that stay inside the ring read as a second ring');
  });

  test('every judgement tier has a colour and a size, and every note type a ceiling', () => {
    // `Record<…>` makes a missing key a typecheck failure; these assert the values are usable, which
    // a type cannot: a `#rrggbb` string and a positive finite multiplier.
    for (const judgement of JUDGEMENTS) {
      if (judgement === 'miss') continue;
      assert.match(BURST_COLOUR[judgement], /^#[0-9a-f]{6}$/, `${judgement}'s burst colour is not #rrggbb`);
      const multiplier = BURST_TIER_MULTIPLIER[judgement];
      assert.ok(multiplier > 0 && multiplier <= 1, `${judgement}'s multiplier is ${multiplier}`);
    }
    for (const type of NOTE_TYPES) {
      assert.ok(BURST_PEAK_RADIUS_PX[type] > 0, `${type}'s peak radius is ${BURST_PEAK_RADIUS_PX[type]}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Spawning: a miss sparks nothing, a hit sparks                          */
/* -------------------------------------------------------------------------- */

describe('burstFor refuses exactly what was not hit', () => {
  test('a miss produces no burst, for every note type', () => {
    for (const type of NOTE_TYPES) {
      assert.equal(burstFor(noteAt(1, type), 'miss', 1000), null, `a missed ${type} still sparked`);
    }
  });

  test('every other judgement produces a burst, a bad included', () => {
    // A `bad` is a hit — the colour table and the tier multiplier are what distinguish it from a
    // `perfect`, which is a different claim from "no feedback at all".
    for (const type of NOTE_TYPES) {
      for (const judgement of JUDGEMENTS) {
        if (judgement === 'miss') continue;
        const burst = burstFor(noteAt(9, type), judgement, 2500);
        assert.notEqual(burst, null, `a ${judgement} ${type} sparked nothing`);
        assert.equal(burst?.type, type);
        assert.equal(burst?.judgement, judgement);
        assert.equal(burst?.noteIndex, 9);
      }
    }
  });

  test('a non-finite instant produces no burst', () => {
    // `state.songTimeMs` is finite by construction, but a hand-built burst could not be, and a
    // burst stamped `NaN` would never satisfy any window test and so never expire.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(burstFor(noteAt(0), 'perfect', bad), null, `${bad} produced a burst`);
    }
  });

  test('the burst carries the note’s hoisted target, not geometry arithmetic', () => {
    // A break's `target` is the playfield centre while its `geometry` is lane 0's placeholder, so
    // this is the field that makes a break's burst land at the centre rather than down a lane.
    const note = noteAt(4, 'break');
    const burst = burstFor(note, 'great', 1000);
    assert.equal(burst?.x, note.target.x);
    assert.equal(burst?.y, note.target.y);
    assert.equal(burst?.lane, note.lane);
    assert.equal(burst?.atMs, 1000);
  });

  test('the seed is deterministic and the same note draws the same star', () => {
    const first = burstFor(noteAt(7), 'perfect', 0)?.seed;
    const second = burstFor(noteAt(7), 'perfect', 0)?.seed;
    assert.equal(first, second);
    assert.ok(Number.isInteger(first) && (first as number) >= 0, `seed ${first} is not a non-negative integer`);
    assert.equal(burstSeedFor(Number.NaN), burstSeedFor(Number.NaN), 'a NaN index hashes unstably');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The lifetime window                                                     */
/* -------------------------------------------------------------------------- */

describe('the window has two closed ends', () => {
  const burst = burstAt(10_000);
  const end = 10_000 + BURST_LIFETIME_MS;

  test('nothing is live before the instant, and nothing at or past the end', () => {
    assert.equal(burstIsLive(burst, 10_000 - 1), false, 'a burst is live before it happened');
    assert.equal(burstIsLive(burst, 10_000), true, 'a burst is not live at its own instant');
    assert.equal(burstIsLive(burst, end - 1), true, 'a burst expired one ms early');
    assert.equal(burstIsLive(burst, end), false, 'a burst is still live at the far edge');
  });

  test('opacity peaks at spawn and is zero at or past the far end', () => {
    // The reading the drawing needs, stated in words: a mark that started invisible would be a
    // mark the player never sees on the frame that matters.
    assert.equal(burstOpacity(burst, 10_000), 1);
    assert.equal(burstOpacity(burst, 10_000 - 1), 0);
    assert.equal(burstOpacity(burst, end), 0);
    assert.equal(burstOpacity(burst, end + 10 * BURST_LIFETIME_MS), 0);
    const half = burstOpacity(burst, 10_000 + BURST_LIFETIME_MS / 2);
    assert.ok(Math.abs(half - 0.5) < 1e-9, `opacity at the half-way point is ${half}, not 0.5`);
  });

  test('the ring grows out of nothing and is gone past the end', () => {
    assert.equal(burstRadiusPx(burst, 10_000), 0, 'the ring is already grown on its first frame');
    assert.equal(burstRadiusPx(burst, 10_000 - 1), 0, 'the ring is drawn before the hit');
    assert.equal(burstRadiusPx(burst, end), 0, 'the ring is still drawn at the far edge');
    assert.equal(burstRadiusPx(burst, end + 10 * BURST_LIFETIME_MS), 0);
    const late = burstRadiusPx(burst, end - 1);
    assert.ok(late > 0.99 * burstPeakRadiusPx(burst), `the ring only reached ${late} of ${burstPeakRadiusPx(burst)}`);
  });

  test('progress runs 0 → 1 and is clamped outside the window', () => {
    assert.equal(burstProgress(burst, 10_000), 0);
    assert.equal(burstProgress(burst, 10_000 - 500), 0, 'progress ran backwards before the instant');
    assert.equal(burstProgress(burst, end), 1);
    assert.equal(burstProgress(burst, end + 5000), 1, 'progress ran past 1 after the window');
    assert.ok(Math.abs(burstProgress(burst, 10_000 + BURST_LIFETIME_MS / 4) - 0.25) < 1e-9);
  });

  test('opacity is non-increasing and radius non-decreasing across the window', () => {
    // The invariant rather than five sample points: an ease that wobbled would still pass the
    // endpoint tests above. The sweep stops at step 99: the window is half-open, so
    // `atMs + BURST_LIFETIME_MS` is *past* the burst and both ramps are 0 there by design — which
    // the endpoint tests above assert on purpose.
    let previousOpacity = Number.POSITIVE_INFINITY;
    let previousRadius = -1;
    for (let step = 0; step < 100; step += 1) {
      const at = 10_000 + (BURST_LIFETIME_MS * step) / 100;
      const opacity = burstOpacity(burst, at);
      const radius = burstRadiusPx(burst, at);
      assert.ok(opacity <= previousOpacity + 1e-12, `opacity rose at step ${step}`);
      assert.ok(radius >= previousRadius - 1e-12, `radius fell at step ${step}`);
      previousOpacity = opacity;
      previousRadius = radius;
    }
  });

  test('a stalled clock draws nothing rather than a smear', () => {
    // `songTime` is `NaN` before the clock's first anchor, and `NaN` compares false against every
    // bound — so this is the assertion that the ramps use the negated comparison.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(burstIsLive(burst, bad), false, `${bad} was live`);
      assert.equal(burstOpacity(burst, bad), 0, `${bad} produced opacity`);
      assert.equal(burstRadiusPx(burst, bad), 0, `${bad} produced a radius`);
      assert.equal(sparkRadiusPx(burst, bad), 0, `${bad} produced a spark`);
    }
    // A burst is never stamped with a non-finite instant — `burstFor` refuses one — so the ramps
    // above are the whole of the stalled-clock surface.
    assert.equal(burstFor(noteAt(0), 'perfect', Number.NaN), null);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The ring is bounded by the ring it sits in                             */
/* -------------------------------------------------------------------------- */

describe('a burst can never out-grow the target it is feedback for', () => {
  test('the peak is inside the touch radius for every type and tier', () => {
    // Against `tuning.ts`, not against a literal: `geometry.ts#targetRingRadius(type)` *is*
    // `hitRadiusPxFor(type)`, so this is "the burst fits the drawn ring", and a change to the
    // tuning radius moves both sides of the comparison.
    for (const type of NOTE_TYPES) {
      for (const judgement of JUDGEMENTS) {
        if (judgement === 'miss') continue;
        const peak = peakFor(type, judgement);
        assert.ok(
          peak <= hitRadiusPxFor(type),
          `${judgement} ${type} bursts to ${peak}, outside its ${hitRadiusPxFor(type)} px target`,
        );
        assert.ok(peak > 0, `${judgement} ${type} bursts to ${peak}`);
      }
    }
  });

  test('a break’s burst stays well inside the rim milestone 3 has to fill', () => {
    // Not a hard requirement — a proportion, recorded so the supernova starts from a fact: at
    // 0.9 × 170 a perfect break burst reaches 153, leaving the rim's last 17 px to the star.
    const peak = peakFor('break', 'perfect');
    assert.ok(peak < hitRadiusPxFor('break'), `${peak} reaches the break rim at ${hitRadiusPxFor('break')}`);
    assert.ok(peak > hitRadiusPxFor('break') * 0.5, `${peak} is too small for the field's centrepiece`);
  });

  test('a perfect is the largest mark and a bad the smallest', () => {
    // The size is a second reading of the judgement, so the order has to match the tier.
    const order: readonly HitJudgement[] = ['perfect', 'great', 'good', 'bad'];
    const peaks = order.map(judgement => peakFor('tap', judgement));
    for (let index = 1; index < peaks.length; index += 1) {
      assert.ok(peaks[index] < peaks[index - 1], `${order[index]} (${peaks[index]}) is not smaller than ${order[index - 1]} (${peaks[index - 1]})`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The table drops the oldest, never the newest                           */
/* -------------------------------------------------------------------------- */

describe('the slot table is a fixed ring buffer', () => {
  test('an empty table takes a burst without dropping one', () => {
    const { slots, dropped } = spawnBurst([], burstAt(0));
    assert.equal(slots.length, 1);
    assert.equal(dropped, 0);
  });

  test('a full table displaces the front, so the newest burst always lands', () => {
    const slots = Array.from({ length: BURST_SLOTS }, (_, index) => burstAt(index));
    const newest = burstAt(9999);
    const result = spawnBurst(slots, newest);

    assert.equal(result.slots.length, BURST_SLOTS, 'the table grew past its slots');
    assert.equal(result.dropped, 1);
    assert.equal(result.slots[BURST_SLOTS - 1].atMs, 9999, 'the newest burst is not in the table');
    assert.equal(result.slots[0].atMs, 1, 'the oldest entry did not leave');
    assert.ok(!result.slots.includes(slots[0]), 'the displaced burst is still in the table');
  });

  test('thirty spawns keep the newest 24 and report exactly six dropped', () => {
    let slots: readonly Burst[] = [];
    let dropped = 0;
    for (let index = 0; index < 30; index += 1) {
      const result = spawnBurst(slots, burstAt(index * 100));
      slots = result.slots;
      dropped += result.dropped;
      assert.ok(slots.length <= BURST_SLOTS, `the table reached ${slots.length} entries`);
    }

    assert.equal(dropped, 30 - BURST_SLOTS);
    assert.equal(slots.length, BURST_SLOTS);
    assert.equal(slots[BURST_SLOTS - 1].atMs, 29 * 100, 'the last spawn is not the newest entry');
    // Exactly the last 24, in insertion order.
    assert.deepEqual(
      slots.map(burst => burst.atMs),
      Array.from({ length: BURST_SLOTS }, (_, index) => (30 - BURST_SLOTS + index) * 100),
    );
  });

  test('a table full of dead bursts takes a new one without growing', () => {
    // "Oldest" and "deadest" are the same entry: a burst dies of old age. So a full table of
    // expired bursts must behave exactly like a full table of live ones.
    const dead = Array.from({ length: BURST_SLOTS }, (_, index) => burstAt(1000 + index));
    const songTime = 1000 + BURST_SLOTS + BURST_LIFETIME_MS + 1;
    for (const burst of dead) assert.equal(burstIsLive(burst, songTime), false, 'a fixture burst is not dead yet');

    const result = spawnBurst(dead, burstAt(songTime));
    assert.equal(result.slots.length, BURST_SLOTS);
    assert.equal(result.dropped, 1);
    assert.equal(burstIsLive(result.slots[BURST_SLOTS - 1], songTime), true, 'the new burst is not the live one');
  });

  test('a spawn never mutates the array it was given', () => {
    // The caller assigns the result to a Reanimated shared value; an in-place write is invisible
    // to the UI runtime, which is the bug this signature exists to prevent.
    const original = [burstAt(0)];
    const frozen = Object.freeze([...original]);
    const result = spawnBurst(frozen, burstAt(1));
    assert.notEqual(result.slots, frozen);
    assert.equal(frozen.length, 1, 'the input array was mutated');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Sparks                                                                  */
/* -------------------------------------------------------------------------- */

describe('the sparks distinguish one hit from the next', () => {
  test('every spark is a unit vector, and none points at another', () => {
    const burst = burstAt(0, 'tap', 'perfect');
    const angles: number[] = [];
    for (let index = 0; index < BURST_SPARKS; index += 1) {
      const { dx, dy } = sparkOffset(burst, index);
      const length = Math.hypot(dx, dy);
      assert.ok(Math.abs(length - 1) < 1e-9, `spark ${index} is not a unit vector (${length})`);
      angles.push(sparkAngleRad(burst, index));
    }
    // Distinct sectors, so five sparks read as a spray rather than as a pile.
    for (let a = 0; a < angles.length; a += 1) {
      for (let b = a + 1; b < angles.length; b += 1) {
        const gap = Math.abs(angles[a] - angles[b]) % (Math.PI * 2);
        assert.ok(Math.min(gap, Math.PI * 2 - gap) > 0.2, `sparks ${a} and ${b} are ${gap} rad apart`);
      }
    }
  });

  test('two notes do not draw the same spray', () => {
    // The whole purpose of the seed: a player hits the same lane many times a song, and an
    // identical star each time reads as a still image. Two *different* note indices, because the
    // index is what the seed hashes.
    assert.notEqual(burstSeedFor(1), burstSeedFor(4), 'two neighbouring note indices share a seed');
    const first = Array.from({ length: BURST_SPARKS }, (_, spark) => sparkAngleRad(burstAt(0, 'tap', 'perfect', 1), spark));
    const second = Array.from({ length: BURST_SPARKS }, (_, spark) => sparkAngleRad(burstAt(0, 'tap', 'perfect', 4), spark));
    assert.notDeepEqual(first, second);
  });

  test('a spark shrinks to nothing over the window', () => {
    const burst = burstAt(0);
    assert.equal(sparkRadiusPx(burst, 0), BURST_SPARK_RADIUS_PX);
    assert.equal(sparkRadiusPx(burst, BURST_LIFETIME_MS), 0);
    assert.ok(sparkRadiusPx(burst, BURST_LIFETIME_MS / 2) < BURST_SPARK_RADIUS_PX);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The layer, read as text                                                 */
/* -------------------------------------------------------------------------- */

/** The layer's live code: block comments, then line comments, removed. */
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

const LAYER = liveCodeOf(readFileSync(fileURLToPath(new URL('./EffectsLayer.tsx', import.meta.url)), 'utf8'));

describe('the layer draws and decides nothing', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(LAYER.length > 2500, `EffectsLayer.tsx stripped to ${LAYER.length} chars — stripper or path broken?`);
  });

  test('it has no time source of its own', () => {
    // Decision 1: one anchor and two readers. A `useFrameCallback` here would be a second clock
    // beside `useSongClock`'s, and the picture could disagree with the judge.
    assert.ok(!/useFrameCallback/.test(LAYER), 'EffectsLayer drives itself from a frame callback');
    assert.ok(!/useSongClock/.test(LAYER), 'EffectsLayer creates a second clock');
  });

  test('it decodes no asset of its own', () => {
    // Plain `Circle` nodes, so a burst costs no second PNG decode and the layer stays out of the
    // asset registry — the reason `NoteSprite`'s atlas is hoisted to one call.
    assert.ok(!/useImage\(/.test(LAYER), 'EffectsLayer starts an image decode');
    assert.ok(!/@\/assets\/registry/.test(LAYER), 'EffectsLayer reaches the asset registry');
  });

  test('it reads no judgement, no session and no diagnostics', () => {
    // The layer is handed a table and a clock. Everything else would be a second reader of the
    // run's state inside the renderer, which is the seam `playfield.test.ts` guards for
    // `Playfield.tsx` and this file guards for its sibling.
    assert.ok(!/@\/game\/session/.test(LAYER), 'EffectsLayer imports the session');
    assert.ok(!/diagnostics/.test(LAYER), 'EffectsLayer reads diagnostics');
    assert.ok(!/input\(/.test(LAYER), 'EffectsLayer calls the reducer');
  });

  test('its child count is a constant, so the hook order is static', () => {
    // A `bursts.map(…)` or a `bursts.length && …` would make the number of hooks depend on data,
    // and React forbids that. The fixed `Array.from({ length: … })` is the mitigation.
    //
    // The length may be `BURST_SLOTS` or `EFFECT_BUDGET.burstSlots`: phase 9 milestone 9 moved the
    // count to the file whose purpose is that number, and `budget.test.ts` asserts the two are one
    // number and that the layer ships the budget's spelling. This scan is widened rather than
    // loosened — the claim it makes (the count is a constant, not data) is unchanged, and the
    // equality it used to imply now lives in a test that can see both files.
    assert.ok(
      /Array\.from\(\{ length: (BURST_SLOTS|EFFECT_BUDGET\.burstSlots) \}/.test(LAYER),
      'the slot count is not a constant',
    );
    assert.ok(!/bursts\.map\(/.test(LAYER), 'the layer maps over the table, so its hook count follows data');
  });

  test('it assigns a new array rather than mutating the shared value', () => {
    // An in-place write to a Reanimated shared value is invisible to the UI runtime.
    assert.ok(!/bursts\.value\.push\(/.test(LAYER), 'the layer pushes into the shared value');
  });
});
