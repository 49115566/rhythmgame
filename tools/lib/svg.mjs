// An SVG document builder: an element tree serialised to a string.
//
// The raster half of the pipeline composes images as data — a tree of nodes that is then
// serialised once, deterministically — rather than by string concatenation at each call
// site, because every string-concatenation art generator ends up with an attribute order
// that depends on the order objects happened to be written in. Here attribute order is
// the order the caller gave, and every number passes through `fmt`.
//
// Five rules keep the output byte-stable, and they are rules rather than conventions
// because a violation is invisible in the render and fatal to the determinism contract:
//
//   1. **No `<text>`, no `font-family`, no `font*` attribute.** `render.mjs` asserts this
//      statically on the shipped string. Font lookup is the one part of rasterisation
//      that depends on the machine's fontconfig policy — measured in the phase plan as a
//      differing render for the same document — so glyphs stay out of the raster and the
//      app composites type at runtime (see the plan's design decision 1).
//   2. **No `Math.random`.** Geometry that needs a random draw takes a named stream from
//      `lib/rng.mjs` (`createStream('artgen/noise/<id>')`), so adding an asset cannot
//      shift another asset's geometry.
//   3. **No clock, no environment.** Nothing in this file reads either.
//   4. **One number formatter.** `fmt` rounds to 3 decimals and normalises `-0`, so a
//      value that differs in its last float bit still serialises identically.
//   5. **Attribute order is insertion order.** `el` takes attrs as an object literal and
//      iterates it in creation order, which is stable for string keys.
//
// The helpers return nodes, not strings, so a composition reads as geometry:
//
//   svgDoc({ width, height }, [
//     rect(0, 0, width, height, { fill: `url(#${bg})` }),
//     circle(800, 800, 420, { fill: `url(#${haze})`, filter: glow },
//   ])
//
// `feGaussianBlur`/`feMerge` and `<mask>` are verified to work in this machine's
// librsvg 2.58.0 (a glowing ring measured a 3× lower halo-band standard deviation than
// the same ring unfiltered, and a radial mask produced a measured 0→1 alpha ramp).
// `blurViaStrokes` is the fallback for any effect that misbehaves on another librsvg:
// the same silhouette drawn several times with increasing width and low opacity.

import { createStream } from './rng.mjs';

// ---------------------------------------------------------------------------
// Numbers and colours
// ---------------------------------------------------------------------------

// The only number formatter in the art pipeline. Three decimals is finer than any
// 1600-px canvas can show (one unit is 0.06 px at that scale) and coarse enough that a
// transcendental difference between Node builds cannot reach the serialised string.
// `-0` is folded because `-0` and `0` are the same pixel but different bytes.
export function fmt(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`svg.fmt: expected a finite number, got ${typeof value === 'number' ? value : typeof value}`);
  }
  const rounded = Math.round(value * 1000) / 1000;
  const normalised = rounded === 0 ? 0 : rounded;
  return Number.isInteger(normalised) ? String(normalised) : normalised.toFixed(3);
}

// `#RRGGBB` plus the one alpha form the pipeline actually uses. Accepting a loose string
// here would let a palette typo reach the renderer as `fill="undefined"`, which librsvg
// draws as black — a silent failure that looks like a design choice.
export function assertHex(value, label = 'colour') {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new TypeError(`svg: ${label} must be a #rrggbb hex string, got ${JSON.stringify(value)}`);
  }
  return value.toLowerCase();
}

export function hexToRgb(hex) {
  const value = assertHex(hex);
  return {
    r: parseInt(value.slice(1, 3), 16) / 255,
    g: parseInt(value.slice(3, 5), 16) / 255,
    b: parseInt(value.slice(5, 7), 16) / 255,
  };
}

// Linear mix, returned as `#rrggbb`. Used to derive a ramp from an accent rather than
// hand-listing eight near-identical hexes per song, which is where palette drift starts.
export function mixHex(a, b, t) {
  const left = hexToRgb(a);
  const right = hexToRgb(b);
  const channel = value => Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${channel(left.r + (right.r - left.r) * t)}${channel(left.g + (right.g - left.g) * t)}${
    channel(left.b + (right.b - left.b) * t)
  }`;
}

// Appends an alpha to a hex, for the places where an `opacity` attribute on a group would
// fade a whole composition instead of one stroke. Kept separate from `assertHex` so a
// caller cannot accidentally pass an 8-digit value into a 6-digit slot.
export function withAlpha(hex, alpha) {
  const value = assertHex(hex);
  const rounded = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${value}${rounded}`;
}

// ---------------------------------------------------------------------------
// Element tree
// ---------------------------------------------------------------------------

// A node is `{ tag, attrs, children }`. Text content is never used: an SVG document made
// of shapes needs no `#text` node, and refusing them keeps rule 1 enforceable by
// construction as well as by assertion.
export function el(tag, attrs = {}, children = []) {
  if (typeof tag !== 'string' || !/^[a-zA-Z][a-zA-Z0-9:-]*$/.test(tag)) {
    throw new TypeError(`svg.el: invalid tag name ${JSON.stringify(tag)}`);
  }
  const flat = [];
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) flat.push(...child.filter(item => item !== null && item !== undefined && item !== false));
    else flat.push(child);
  }
  return { tag, attrs, children: flat };
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function serialiseNode(node, indent) {
  const pad = '  '.repeat(indent);
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== false)
    .map(([key, value]) => {
      // Numbers go through `fmt`; a caller that formats by hand can slip past the one
      // formatter, so this is the backstop rather than a duplicate.
      const text = typeof value === 'number' ? fmt(value) : String(value);
      return `${key}="${escapeAttr(text)}"`;
    });
  const open = `${pad}<${node.tag}${attrs.length > 0 ? ` ${attrs.join(' ')}` : ''}`;
  if (node.children.length === 0) return `${open}/>`;
  const inner = node.children.map(child => serialiseNode(child, indent + 1)).join('\n');
  return `${open}>\n${inner}\n${pad}</${node.tag}>`;
}

export function serialise(node) {
  return `${serialiseNode(node, 0)}\n`;
}

// The document wrapper. `viewBox` defaults to the pixel size, so a 2400×1000 canvas is
// addressed in its own coordinates and the renderer's `-w`/`-h` only has to agree.
export function svgDoc({ width, height, viewBox = `0 0 ${fmt(width)} ${fmt(height)}` }, children = []) {
  return el(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: fmt(width),
      height: fmt(height),
      viewBox,
    },
    children,
  );
}

// A `<defs>` block, hoisted to the front of the document by `compose` in the art modules.
// Kept as a plain helper so a caller can build gradients and filters and then place them.
export function defs(children = []) {
  return el('defs', {}, children);
}

// ---------------------------------------------------------------------------
// Basic shapes
// ---------------------------------------------------------------------------

export function rect(x, y, width, height, attrs = {}) {
  return el('rect', { x: fmt(x), y: fmt(y), width: fmt(width), height: fmt(height), ...attrs });
}

export function circle(cx, cy, r, attrs = {}) {
  return el('circle', { cx: fmt(cx), cy: fmt(cy), r: fmt(r), ...attrs });
}

export function ellipse(cx, cy, rx, ry, attrs = {}) {
  return el('ellipse', { cx: fmt(cx), cy: fmt(cy), rx: fmt(rx), ry: fmt(ry), ...attrs });
}

export function path(d, attrs = {}) {
  if (typeof d !== 'string' || d.length === 0) throw new TypeError('svg.path: empty path data');
  return el('path', { d, ...attrs });
}

export function group(attrs = {}, children = []) {
  return el('g', attrs, children);
}

// ---------------------------------------------------------------------------
// Gradients and glows
// ---------------------------------------------------------------------------

// `stops` is `[{ offset, color, opacity? }, …]`. Offsets are 0..1 and are emitted in the
// order given: librsvg honours `offset` regardless of order, but a stable order keeps the
// document diffable.
function stopNodes(stops) {
  if (!Array.isArray(stops) || stops.length < 2) {
    throw new TypeError('svg: a gradient needs at least two stops');
  }
  return stops.map(stop =>
    el('stop', {
      offset: fmt(stop.offset),
      'stop-color': assertHex(stop.color, 'gradient stop colour'),
      'stop-opacity': stop.opacity === undefined ? undefined : fmt(stop.opacity),
    }),
  );
}

export function linearGradient(id, stops, { x1 = 0, y1 = 0, x2 = 1, y2 = 0, units = 'objectBoundingBox' } = {}) {
  return el('linearGradient', { id, x1: fmt(x1), y1: fmt(y1), x2: fmt(x2), y2: fmt(y2), gradientUnits: units }, stopNodes(stops));
}

export function radialGradient(id, stops, { cx = 0.5, cy = 0.5, r = 0.5, fx, fy, units = 'objectBoundingBox' } = {}) {
  return el(
    'radialGradient',
    {
      id,
      cx: fmt(cx),
      cy: fmt(cy),
      r: fmt(r),
      fx: fx === undefined ? undefined : fmt(fx),
      fy: fy === undefined ? undefined : fmt(fy),
      gradientUnits: units,
    },
    stopNodes(stops),
  );
}

// The glow filter. `feGaussianBlur` softens the source, `feMerge` composites the original
// on top of the blurred copy — a halo behind an intact shape. Verified on librsvg 2.58.0:
// the same ring measured a halo-band standard deviation of 0.300 unfiltered against 0.101
// filtered, with the mean unchanged, which is the signature of a real blur rather than a
// dropped filter.
//
// The filter region is widened because the default (-10%..120%) clips a large blur at the
// canvas edge and produces a hard rectangle where the falloff should fade out.
export function glowFilter(id, { stdDeviation = 12, merge = true, region = 0.6 } = {}) {
  if (!(stdDeviation > 0)) throw new TypeError(`svg.glowFilter: stdDeviation must be positive, got ${stdDeviation}`);
  const parts = [el('feGaussianBlur', { stdDeviation: fmt(stdDeviation), result: 'softened' })];
  if (merge) {
    parts.push(
      el('feMerge', {}, [
        el('feMergeNode', { in: 'softened' }),
        el('feMergeNode', { in: 'SourceGraphic' }),
      ]),
    );
  }
  return el(
    'filter',
    {
      id,
      x: fmt(-region),
      y: fmt(-region),
      width: fmt(1 + region * 2),
      height: fmt(1 + region * 2),
      filterUnits: 'objectBoundingBox',
      'color-interpolation-filters': 'sRGB',
    },
    parts,
  );
}

// The documented fallback for a librsvg whose filters misbehave: the same silhouette
// stroked several times, widening and fading, which approximates a blur with no filter
// primitive at all. Returns an array of nodes rather than a filter so the caller can
// still use it inside a `<g>`.
export function blurViaStrokes(d, { color, width, passes = 4, alpha = 0.16 }) {
  const nodes = [];
  for (let i = passes; i >= 1; i -= 1) {
    const factor = i / passes;
    nodes.push(
      path(d, {
        fill: 'none',
        stroke: color,
        'stroke-width': fmt(width * (1 + factor * 3)),
        'stroke-linecap': 'round',
        'stroke-opacity': fmt(alpha * (1 - factor * 0.8)),
      }),
    );
  }
  return nodes;
}

// A mask whose alpha ramps from opaque at the centre to transparent at the edge. This is
// what fades a motif out before it reaches the canvas border, so an image never ends in a
// hard cut. Verified: a radial-gradient mask produced centre 0.996, corner 0.000.
export function maskFrom(id, { width, height, cx = 0.5, cy = 0.5, r = 0.5, fill = '#ffffff' }) {
  return el('mask', { id, maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: fmt(width), height: fmt(height) }, [
    rect(0, 0, width, height, { fill: `url(#${id}-ramp)` }),
    // The ramp lives inside the mask so a caller cannot forget to define it.
    el(
      'radialGradient',
      {
        id: `${id}-ramp`,
        cx: fmt(cx * width),
        cy: fmt(cy * height),
        r: fmt(r * Math.max(width, height)),
        gradientUnits: 'userSpaceOnUse',
      },
      [
        el('stop', { offset: '0', 'stop-color': assertHex(fill), 'stop-opacity': '1' }),
        el('stop', { offset: '0.62', 'stop-color': assertHex(fill), 'stop-opacity': '0.82' }),
        el('stop', { offset: '1', 'stop-color': assertHex(fill), 'stop-opacity': '0' }),
      ],
    ),
  ]);
}

// ---------------------------------------------------------------------------
// Path geometry
// ---------------------------------------------------------------------------

function pointsArg(value) {
  if (!Array.isArray(value) || value.length < 2) {
    throw new TypeError(`svg: need at least two points, got ${Array.isArray(value) ? value.length : typeof value}`);
  }
  return value;
}

function point([x, y]) {
  return `${fmt(x)} ${fmt(y)}`;
}

// A closed polygon through `[[x, y], …]`.
export function polygonPath(points) {
  return `M${pointsArg(points).map(point).join(' L')} Z`;
}

// An open polyline, for traces and lane guides.
export function polylinePath(points) {
  return `M${pointsArg(points).map(point).join(' L')}`;
}

// A star: `points` spikes alternating between `outer` and `inner` radius, rotated by
// `rotation` radians. A four-point star with a small `inner` ratio is the sparkle the
// wireframe doodles; a five-point one is the break-star. Both come from here.
export function starPath({ cx, cy, points = 5, outer, inner, rotation = 0 }) {
  if (!Number.isInteger(points) || points < 3) {
    throw new TypeError(`svg.starPath: points must be an integer ≥ 3, got ${points}`);
  }
  if (!(outer > 0) || !(inner > 0)) {
    throw new TypeError(`svg.starPath: radii must be positive, got outer ${outer} inner ${inner}`);
  }
  const step = Math.PI / points;
  const verts = [];
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    // −π/2 starts the first spike at twelve o'clock, which is what "a star" means to a
    // person looking at it.
    const angle = rotation - Math.PI / 2 + i * step;
    verts.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return polygonPath(verts);
}

// A crescent: an outer disc with an offset disc subtracted, using `fill-rule="evenodd"`.
// Two same-radius arcs joined at their intersection points degenerate to a sliver (a
// first attempt did exactly that and rendered nothing), so the subtracted circle has its
// own radius and the rule does the work. `depth` is how far the bite is taken, as a
// fraction of `r`.
export function crescentPath({ cx, cy, r, depth = 0.52, rotation = 0, innerScale = 0.94 }) {
  if (!(r > 0)) throw new TypeError(`svg.crescentPath: r must be positive, got ${r}`);
  if (!(depth > 0 && depth < 1.6)) {
    throw new TypeError(`svg.crescentPath: depth must be in (0, 1.6), got ${depth}`);
  }
  const bite = r * innerScale;
  const dx = r * depth * Math.cos(rotation);
  const dy = r * depth * Math.sin(rotation);
  const ring = (centreX, centreY, radius) =>
    `M${fmt(centreX - radius)} ${fmt(centreY)} ` +
    `A${fmt(radius)} ${fmt(radius)} 0 1 0 ${fmt(centreX + radius)} ${fmt(centreY)} ` +
    `A${fmt(radius)} ${fmt(radius)} 0 1 0 ${fmt(centreX - radius)} ${fmt(centreY)} Z`;
  return `${ring(cx, cy, r)}${ring(cx + dx, cy + dy, bite)}`;
}

// A cloud: a flat-bottomed run of overlapping arcs, closed along its base. Built from
// `bumps` arcs of varying radius so it reads as the doodle's "cloud-like lower shape"
// rather than as a scalloped rectangle.
export function cloudPath({ cx, cy, width, bumps = 3, rise = 0.42 }) {
  if (!(width > 0)) throw new TypeError(`svg.cloudPath: width must be positive, got ${width}`);
  if (!Number.isInteger(bumps) || bumps < 2) {
    throw new TypeError(`svg.cloudPath: bumps must be an integer ≥ 2, got ${bumps}`);
  }
  const radius = width / (bumps * 1.6);
  const radiusRise = radius * rise;
  const left = cx - width / 2;
  const base = cy + radius * 0.36;
  let d = `M${fmt(left)} ${fmt(base)}`;
  for (let i = 0; i < bumps; i += 1) {
    const r = i === 1 ? radiusRise * 1.18 : radius * 0.94;
    const endX = left + ((i + 1) * width) / bumps;
    d += ` A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(endX)} ${fmt(base)}`;
  }
  return `${d} L${fmt(cx + width / 2)} ${fmt(base)} Z`;
}

// A chain of chevrons marching along a line — useful for rhythm marks, and now for two live
// callers: the lane-change marker's shaft (`atlas.mjs`) and the jackets' drum'n'bass speed marks.
// Each chevron is an open V of `length` along the chain direction and `spread` across it.
export function chevronChain({
  x = 0,
  y = 0,
  count = 4,
  spacing = 60,
  length = 34,
  spread = 26,
  direction = 0,
  alternate = false,
}) {
  if (!Number.isInteger(count) || count < 1) {
    throw new TypeError(`svg.chevronChain: count must be an integer ≥ 1, got ${count}`);
  }
  const paths = [];
  for (let i = 0; i < count; i += 1) {
    const along = i * spacing;
    const flip = alternate && i % 2 === 1 ? -1 : 1;
    // Local frame: the chevron points along +x before rotation.
    const local = [
      [along, -spread],
      [along + length, 0],
      [along, spread * flip],
    ];
    const cos = Math.cos(direction);
    const sin = Math.sin(direction);
    paths.push(
      polylinePath(
        local.map(([lx, ly]) => [x + lx * cos - ly * sin, y + lx * sin + ly * cos]),
      ),
    );
  }
  // One node with several subpaths is a single draw call for the renderer and one line in
  // the document, which keeps jackets diffable.
  return paths.join(' ');
}

// A circular arc as an explicit path, for the petal rings. `sweep` is in radians.
export function arcPath({ cx, cy, r, from, to }) {
  const start = [cx + Math.cos(from) * r, cy + Math.sin(from) * r];
  const end = [cx + Math.cos(to) * r, cy + Math.sin(to) * r];
  const large = Math.abs(to - from) > Math.PI ? 1 : 0;
  const sweep = to > from ? 1 : 0;
  return `M${point(start)} A${fmt(r)} ${fmt(r)} 0 ${large} ${sweep} ${point(end)}`;
}

// A ring of `count` radial ticks, returned as one path. Cheaper and more regular than
// counting `<line>` elements.
export function tickRing({ cx, cy, r, count = 24, length = 12, rotation = 0 }) {
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    const angle = rotation + (i / count) * Math.PI * 2;
    const inner = [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
    const outer = [cx + Math.cos(angle) * (r + length), cy + Math.sin(angle) * (r + length)];
    parts.push(`M${point(inner)} L${point(outer)}`);
  }
  return parts.join(' ');
}

// An 8-bit style staircase: the outline of a shape drawn on a coarse grid, stepped so a
// curve becomes axis-aligned runs. `runs` is `[{ x, y, w }]` in grid cells and the caller
// supplies `cell`; this exists so the chiptune jacket is blocks, not a resampled curve.
export function blockRunsPath({ runs, cell, x = 0, y = 0 }) {
  return runs
    .map(run => polygonPath([
      [x + run.x * cell, y + run.y * cell],
      [x + (run.x + run.w) * cell, y + run.y * cell],
      [x + (run.x + run.w) * cell, y + (run.y + (run.h ?? 1)) * cell],
      [x + run.x * cell, y + (run.y + (run.h ?? 1)) * cell],
    ]))
    .join(' ');
}

// ---------------------------------------------------------------------------
// Seeded overlays
// ---------------------------------------------------------------------------

// A seeded noise field as a `<pattern>` of small circles.
//
// SVG has no compact per-pixel noise primitive: `feTurbulence` exists and is seeded by
// `seed`, but its output is not specified to be identical across implementations, which
// is exactly the kind of dependency this pipeline refuses. A dot pattern of deterministic
// positions is duller but reproducible, and at jacket scale it reads as grain.
//
// `id` names the RNG stream, so two overlays with different ids get different fields and
// adding one cannot shift another.
export function noiseOverlay({ id, stream, seedCell = 6, cell = 6, opacity = 0.08, color = '#ffffff', width = 100, height = 100 }) {
  const rng = stream ?? createStream(`artgen/noise/${id}`);
  const dots = [];
  for (let y = cell / 2; y < height; y += cell) {
    for (let x = cell / 2; x < width; x += cell) {
      const jitterX = (rng.unipolar() - 0.5) * cell * 0.7;
      const jitterY = (rng.unipolar() - 0.5) * cell * 0.7;
      const radius = 0.22 + rng.unipolar() * 0.34;
      dots.push(circle(x + jitterX, y + jitterY, radius, { fill: color, 'fill-opacity': fmt(0.35 + rng.unipolar() * 0.65) }));
    }
  }
  const pattern = el(
    'pattern',
    {
      id,
      x: '0',
      y: '0',
      width: fmt(width),
      height: fmt(height),
      patternUnits: 'userSpaceOnUse',
    },
    dots,
  );
  return {
    definition: pattern,
    fill: `url(#${id})`,
    opacity: fmt(opacity),
    seedCell,
  };
}

// ---------------------------------------------------------------------------
// Composition guard
// ---------------------------------------------------------------------------

// Every art module calls this on its serialised document before handing it to the
// renderer. `render.mjs` asserts the same thing at the point of shipping; doing it here
// too means a mistake is reported against the module that made it.
export function assertTextFree(svgString, label) {
  if (/<text[\s>]/.test(svgString)) {
    throw new Error(`${label}: generated SVG contains <text>, which the pipeline forbids (fonts are not reproducible)`);
  }
  if (/font(-family|-size|-weight|-style)?\s*=/.test(svgString)) {
    throw new Error(`${label}: generated SVG sets a font attribute, which the pipeline forbids`);
  }
  if (/<image[\s>]/.test(svgString) || /xlink:href/.test(svgString)) {
    throw new Error(`${label}: generated SVG references an external image; every raster must be self-contained`);
  }
  return svgString;
}
