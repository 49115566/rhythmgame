/**
 * The shared neon component kit — phase 6, milestone 1.
 *
 * Eight components six menu screens draw with, so a pill, a card, a tab, a stepper, a slider, a
 * toggle, a toast and an icon button each exist once instead of once per screen. Before this, the app
 * had three locally-styled `Pressable`s in three routes (`app/pause.tsx#MenuButton`,
 * `app/results.tsx#CardButton`, `app/game.tsx#DebugButton`) — the same idea three times, which is what
 * phase 6 would otherwise have made seven.
 *
 * # Explicit named re-exports, not `export *`
 *
 * The repository has no barrels before this one, and this one is deliberately boring: a reader can
 * see all eight names in one place, and a `typecheck` error inside a component still reports
 * **through the component's own file** rather than as "the barrel is broken". `export *` from eight
 * `.tsx` files would make a single broken import report as an error at the barrel and send the next
 * reader to this file, which contains no logic.
 *
 * # These are React Native modules
 *
 * Every file here imports `react-native` (and two import Skia), so **nothing in this directory is
 * loadable by the Node test runner**. That is why `menuLayout.ts` — the layout table and its
 * conversion — lives beside `theme.ts` rather than inside the kit: it is the part of this milestone a
 * test can prove. The components' correctness proof this milestone is `npm run typecheck`; they first
 * draw on a phone in milestone 6, and the plan says so rather than implying a device pass happened.
 */

export { PillButton } from './PillButton';
export type { PillButtonProps, PillVariant } from './PillButton';

export { MenuCard, cardContentStyle } from './MenuCard';
export type { MenuCardProps } from './MenuCard';

export { SectionTab } from './SectionTab';
export type { SectionTabProps } from './SectionTab';

export { Stepper } from './Stepper';
export type { StepperProps } from './Stepper';

export { VolumeSlider, VOLUME_MAX, VOLUME_MIN } from './VolumeSlider';
export type { VolumeSliderProps } from './VolumeSlider';

export { ToggleRow } from './ToggleRow';
export type { ToggleRowProps } from './ToggleRow';

export { Toast } from './Toast';
export type { ToastProps } from './Toast';

export { IconButton, GlyphMark, GLYPH_NAMES } from './IconButton';
export type { GlyphName, IconButtonProps } from './IconButton';

export { CurrencyPill } from './CurrencyPill';
export type { CurrencyPillProps } from './CurrencyPill';
