import { Platform } from 'react-native';

/**
 * Design tokens for Lyra.
 *
 * Deliberately small: colours and type only. A spacing/radius/scale system is
 * phase-3+ shape, not phase-1 spike shape — adding one now would be inventing a
 * design system around four probe screens.
 *
 * Every value here is a system-font / plain-colour constant. The project ships
 * no custom fonts (phase 1 keeps to the platform's own faces), so `fonts` names
 * platform faces rather than font files.
 */

export const colors = {
  /** The design stage itself — §3.8's 1600×1000 canvas. */
  background: '#0B0B12',
  /**
   * Everything outside the stage. Deliberately darker than `background` so the
   * stage rectangle is visible as a rectangle rather than inferred by its
   * contents. §3.8: background art extends past the stage, UI stays inside.
   */
  letterbox: '#000000',
  /** Raised panel-ish fill, e.g. a readout block against `background`. */
  surface: '#15151F',
  /** Hairline border drawn around the stage edge. */
  stageBorder: 'rgba(242, 242, 247, 0.14)',
  textPrimary: '#F2F2F7',
  textSecondary: '#8E8E9A',
  accent: '#5EE0C0',
} as const;

export const type = {
  title: {
    fontSize: 28,
    letterSpacing: 1,
    color: colors.textPrimary,
  },
  label: {
    fontSize: 13,
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  /**
   * For printed numbers. Monospace so window/inset digits line up in a column
   * and are easy to transcribe into the session report.
   */
  readout: {
    fontSize: 13,
    letterSpacing: 0.5,
    color: colors.textPrimary,
  },
} as const;

export const fonts = {
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }) as string,
} as const;
