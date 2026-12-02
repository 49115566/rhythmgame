/**
 * The two menu characters' colours — phase 6, milestone 4.
 *
 * **One file beyond the milestone's declared list**, on `layout.ts`'s precedent (phase 3's
 * milestone 5, and phase 3's plan records the same trade): the mascot and the pet are drawn
 * as a *set*, so their shared hexes want one owner, and that owner has to be checkable
 * without a renderer. A `.tsx` cannot be that owner — `node --test` cannot load a module
 * that imports Skia — and `pose.ts` is the pose arithmetic, where a colour would muddy what
 * the file is for. So the pair's palette lives here, is imported by both components, and
 * `pose.test.ts` checks it: every value is `#rrggbb`, no live value is already grey, and
 * every muted value *is* grey channel-for-channel.
 *
 * # Which colours, and where they come from
 *
 * The wireframe is pencil on paper — `05_home_menu.json#mascot` says "diagonal graphite
 * hatching" and `#mascot_pet` "light graphite hatching" — so it fixes **structure** and not
 * hue: a hatched head, a hatched torso, a raised arm, a blob with ears. The stage these
 * characters stand on is `colors.background` `#0B0B12` (`@/ui/theme`), so the drawing's
 * outline is the wireframe's graphite restated bright enough to read on a dark stage —
 * the same move `Playfield.tsx` makes for its structural strokes, and for the same reason:
 * `tools/artgen/palettes.mjs` is the project's single source of truth for **song** colour
 * and has no rows for character art, so there is nothing upstream to mirror and therefore
 * nothing for `palette:check` to compare. Mirrors that could only ever pass are worse than
 * none; these are local tokens with a machine-checked shape instead.
 *
 * `accent` is the one place a song's identity can reach the character: `Mascot.tsx` draws
 * its trim in `songPalette.glow` when the caller provides one, and falls back to this
 * value. That is what makes `MascotProps.songPalette` a working prop rather than a
 * placeholder — and it stays a *trim* (a band, a blush), never the whole silhouette, so a
 * character does not become a different character per song.
 *
 * # `muted`, and what it is for
 *
 * Decision 7 names a `muted` prop and does not define it. This file reads it as **the
 * greyscale treatment for a preview that is not drawable yet** — the unowned-card idiom
 * `project-description.md` §3.5 asks for on the Customization and Shop cards — which is
 * why `mutedPalette()` exists here rather than a second hand-picked set of hexes: greyscale
 * is arithmetic (`toGreyscale`), so the test can prove the muted pair is grey and the live
 * pair is not.
 *
 * The other reading — `muted` as "the Mascot setting is off" — is **not** implemented,
 * because milestone 6 is explicit that Home *hides* the character when `settings.mascot` is
 * off. A hidden character and a grey one are different answers to the same setting, and the
 * plan chose hiding for the setting; `muted` is therefore for previews, and a caller with
 * no preview passes nothing. Whoever wires the setting reads that line, not this file.
 */

/** `#rrggbb`, lowercase or uppercase — the shape every value here must have. */
const HEX = /^#[0-9a-fA-F]{6}$/;

/** One character's colour roles. Shared by the mascot and the pet so the pair reads as a set. */
export type CharacterColours = {
  /** The silhouette's line — every stroke. */
  outline: string;
  /** Mascot: the face and hands. Pet: the body's base. */
  skin: string;
  /** Mascot: the hair cap and fringe. */
  hair: string;
  /** Mascot: the torso and legs. Pet: the ears. */
  cloth: string;
  /** The second, darker cloth tone — what makes hatching read as shading. */
  clothShade: string;
  /** The warm accent: a hair band, a cheek, the pet's inner ear. */
  accent: string;
  /** Eye ink. */
  eye: string;
  /** The squiggle face line on the pet, and the mascot's mouth. */
  face: string;
};

/**
 * The live pair. Hues are picked off the stage's own palette — a violet-blue that sits
 * between `colors.surface` `#15151F` and the songs' glows, with a warm skin and a mint
 * accent that matches `colors.accent` `#5EE0C0` closely enough to belong to the same app.
 */
export const CHARACTER_PALETTE: Readonly<CharacterColours> = {
  outline: '#E8E6F2',
  skin: '#F3D3BE',
  hair: '#3B3470',
  cloth: '#4C58B8',
  clothShade: '#2E3670',
  accent: '#5EE0C0',
  eye: '#1B1730',
  face: '#1B1730',
};

/**
 * One `#rrggbb` colour as its perceived-luminance grey, still `#rrggbb`.
 *
 * Rec. 601 weights, which is the cheap approximation every grey ramp uses and is more than
 * enough for a preview treatment: the point is that the muted pair is *unambiguously* grey,
 * not that the luminance is colorimetric. The test asserts `r === g === b` on every result,
 * so a wrong weight is invisible and a wrong *shape* is caught.
 *
 * A value that is not `#rrggbb` is returned unchanged rather than coerced — the palette is
 * a literal, the test checks it, and a renderer that silently greyed an unparseable string
 * would hide the typo that `isHexColour` exists to find.
 */
export function toGreyscale(hex: string): string {
  'worklet';
  if (!HEX.test(hex)) return hex;

  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  const clamped = luminance < 0 ? 0 : luminance > 255 ? 255 : luminance;
  const channel = clamped.toString(16).padStart(2, '0');

  return `#${channel}${channel}${channel}`;
}

/** Whether `value` has the shape Skia can parse as a colour — `#rrggbb`. */
export function isHexColour(value: string): boolean {
  'worklet';
  return HEX.test(value);
}

/**
 * The pair's palette, greyscale when `muted`.
 *
 * A function rather than two frozen objects so there is one definition of every role: the
 * muted pair cannot gain a role the live pair lacks, and a colour added to one is greyed in
 * the other without a second edit.
 */
export function characterColours(muted = false): CharacterColours {
  if (!muted) return CHARACTER_PALETTE;

  return {
    outline: toGreyscale(CHARACTER_PALETTE.outline),
    skin: toGreyscale(CHARACTER_PALETTE.skin),
    hair: toGreyscale(CHARACTER_PALETTE.hair),
    cloth: toGreyscale(CHARACTER_PALETTE.cloth),
    clothShade: toGreyscale(CHARACTER_PALETTE.clothShade),
    accent: toGreyscale(CHARACTER_PALETTE.accent),
    eye: toGreyscale(CHARACTER_PALETTE.eye),
    face: toGreyscale(CHARACTER_PALETTE.face),
  };
}
