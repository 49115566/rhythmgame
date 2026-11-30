// The only randomness allowed in the asset pipeline.
//
// `mulberry32` is a 32-bit generator with a 2^32 period: three shifts, one
// multiply, one add. It is chosen for being short enough to read and check, and
// because it consumes no library and no `Math.random` — which is unseedable and
// therefore banned from every generator in `tools/`.
//
// Two rules the rest of the pipeline depends on:
//
// 1. Every sound draws from a *named* stream (`streamSeed('sfx/tap-1')`), not from
//    a shared global counter. Adding, removing or reordering a step then cannot
//    shift another asset's noise, which is what keeps a later milestone from
//    silently rewriting milestone 1's bytes.
// 2. A seed is a uint32. A typo (`NaN`, a float, a missing argument) throws rather
//    than falling back to 0, because a generator that quietly seeds with zero still
//    produces plausible-looking audio — the failure would surface as "all the noise
//    sounds the same" three milestones later.

const UINT32_MAX = 0xffff_ffff;

export function assertSeed(seed, label = 'seed') {
  if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > UINT32_MAX) {
    throw new TypeError(
      `${label} must be an integer in 0..${UINT32_MAX}, got ${typeof seed === 'number' ? seed : typeof seed}`,
    );
  }
  return seed;
}

// Returns a function producing floats in [0, 1). The internal state advances by
// exactly the same sequence for the same seed on every platform: all operations are
// uint32 integer arithmetic except the final divide, so there is no float drift to
// accumulate.
export function mulberry32(seed) {
  let state = assertSeed(seed) >>> 0;
  return function next() {
    state = (state + 0x6d2b_79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// FNV-1a over the UTF-16 code units of `name`, giving each named stream a stable
// uint32 seed that is a pure function of its name. Code units rather than UTF-8
// bytes so the result cannot depend on the platform's encoding.
export function streamSeed(name) {
  if (typeof name !== 'string' || name.length === 0) {
    throw new TypeError(`stream name must be a non-empty string, got ${typeof name}`);
  }
  let hash = 0x811c_9dc5;
  for (let i = 0; i < name.length; i += 1) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x0100_0193) >>> 0;
  }
  return hash >>> 0;
}

// A named stream with the two accessors the synth actually uses. `white()` is
// bipolar in [-1, 1), `unipolar()` is [0, 1); both come from the same sequence, so
// a render that switches between them still consumes exactly one draw per call.
export function createStream(name) {
  const seed = streamSeed(name);
  const next = mulberry32(seed);
  return {
    name,
    seed,
    unipolar: () => next(),
    white: () => next() * 2 - 1,
  };
}
