// Shared assertion kit for the asset pipeline.
//
// A generator that fails must name the asset and the reason, because the person
// reading the build output is looking for a finding, not a stack trace. Every
// assertion in `tools/` therefore throws `AssetAssertionError`, which carries
// `.path` and `.reason`; `build-assets.mjs` prints them as
// `✗ <step> <path>: <reason>` and exits non-zero.
//
// Anything that throws something else is a bug in the pipeline rather than in an
// asset, and is reported by `formatUnknown` with the message and the first stack
// frame only — enough to locate it, short enough to read in a build log.

export class AssetAssertionError extends Error {
  constructor(assetPath, reason) {
    super(`${assetPath}: ${reason}`);
    this.name = 'AssetAssertionError';
    this.path = assetPath;
    this.reason = reason;
  }
}

// Turns a value into something readable inside an assertion message, so a failure
// never reports `[object Object]` or a float to seventeen digits.
export function describe(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return String(value);
    return String(Number(value.toPrecision(6)));
  }
  if (typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const inner = value.map(describe).join(', ');
    return `[${inner.length > 160 ? `${inner.slice(0, 157)}...` : inner}]`;
  }
  let json;
  try {
    json = JSON.stringify(value);
  } catch {
    json = String(value);
  }
  if (json === undefined) return String(value);
  return json.length > 160 ? `${json.slice(0, 157)}...` : json;
}

// `label` names the property under test ("channels", "decoded peak"), so the
// message reads as a fact about a named attribute rather than a bare comparison.
export function assert(condition, assetPath, reason) {
  if (!condition) throw new AssetAssertionError(assetPath, reason);
}

export function assertEqual(actual, expected, assetPath, label) {
  if (actual !== expected) {
    throw new AssetAssertionError(
      assetPath,
      `${label} is ${describe(actual)}, expected ${describe(expected)}`,
    );
  }
}

export function assertOneOf(value, allowed, assetPath, label) {
  if (!allowed.includes(value)) {
    throw new AssetAssertionError(
      assetPath,
      `${label} is ${describe(value)}, expected one of ${allowed.map(describe).join(', ')}`,
    );
  }
}

// Inclusive on both ends. Written with explicit comparisons so NaN fails here
// rather than slipping through a `>=`/`<=` pair on a value nobody validated.
export function assertRange(value, low, high, assetPath, label, unit = '') {
  const suffix = unit ? unit : '';
  if (!(typeof value === 'number' && value >= low && value <= high)) {
    throw new AssetAssertionError(
      assetPath,
      `${label} is ${describe(value)}${suffix}, expected within ${describe(low)}..${describe(high)}${suffix}`,
    );
  }
}

export function assertClose(actual, expected, tolerance, assetPath, label, unit = '') {
  const suffix = unit ? unit : '';
  if (!(Math.abs(actual - expected) <= tolerance)) {
    throw new AssetAssertionError(
      assetPath,
      `${label} is ${describe(actual)}${suffix}, expected ${describe(expected)}${suffix} ` +
        `within ±${describe(tolerance)}${suffix}`,
    );
  }
}

// For genuine bugs: a message plus the innermost stack frame that is not this
// file, which is the line that actually threw.
export function formatUnknown(error) {
  if (!(error instanceof Error)) return `unexpected value thrown: ${describe(error)}`;
  const frames = String(error.stack ?? '')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('at '))
    .filter(line => !line.includes('/lib/assert.mjs'));
  const head = `${error.name}: ${error.message}`;
  return frames.length > 0 ? `${head}\n    ${frames[0]}` : head;
}
