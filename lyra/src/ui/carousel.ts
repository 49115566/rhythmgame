/**
 * Song Select's carousel arithmetic — phase 6, milestone 7.
 *
 * `04_song_select.json` draws "four visible song rows, angled slightly and receding toward the
 * left disk edge", a `dj_disk_edge` that "makes the list look like a jukebox or DJ disk", and a
 * `preview_jacket` whose art cross-fades when the selection changes. This module owns every
 * number in that sentence that can be checked without a phone: the row pitch, the fan's
 * offsets, the snap's arithmetic, the disk's rotation and the cross-fade's weights. The screen
 * (`app/select.tsx`) turns them into views.
 *
 * The split is `pose.ts`'s and `layout.ts`'s: a module that imports `react-native` or Skia
 * cannot be loaded by `node --test`, so anything a test must see lives here. `carousel.test.ts`
 * reads the wireframe back off disk and compares the transcribed numbers, exactly as
 * `pose.test.ts` does for the character boxes.
 *
 * # Five corrections to the phase-6 plan's prose, each with its reason
 *
 * The approved plan is the contract; four of its sentences for this milestone are sketches the
 * repository contradicts, and prior milestones recorded that kind of correction in the file
 * header rather than half-honouring it (`MenuCard`'s "a correction to the plan's prose",
 * `menuLayout`'s `noteSpeedRowValueBox`).
 *
 * 1. **The pitch is a transcription, not an invention.** The plan proposed a hand-picked
 *    `CAROUSEL_SNAP_PX`. `song_list.style` already states `row_height_px: 96`,
 *    `jacket_size_px: 48` and `font_size_px: 24`, and `available_difficulty_dots.style`
 *    states `diameter_px: 22` and `gap_px: 10`. Those are spec facts, so they are named
 *    constants here and `carousel.test.ts` reads them back out of the JSON — four numbers
 *    stop being invisible instead of becoming four numbers nobody can check.
 * 2. **`CAROUSEL_DECEL` has no caller, so it is not here.** The plan's decay constant was
 *    for a physical fling. Snapping is a *settle*: `snapTo`'s velocity bias consumes the
 *    fling to choose the row, and `withTiming` takes the drag to it. A decay constant with
 *    nothing reading it is what `theme.ts` calls "how a design system starts to rot", so it
 *    is replaced by {@link CAROUSEL_SETTLE_MS_PER_ROW}, which the screen passes to
 *    `withTiming` on every snap.
 * 3. **`snapTo` takes the row count.** The plan's `snapTo(dragOffset, velocity)` cannot
 *    clamp: the two bounds it has to satisfy are the list's ends, so the bound is an
 *    argument — `snapTo(position, velocity, rowCount)`. That also makes both clamp cases
 *    testable without importing `SONG_IDS`, which is what keeps this file at **zero
 *    imports** and therefore Node-loadable by construction (`@/design/canvas`'s argument).
 * 4. **The units are design px, and that is a real trap.** One row of travel is 96 *design*
 *    px. The responder on the list reports *screen* px, so `app/select.tsx` divides every
 *    `dy` by `StageMetrics.scale` before it reaches this module. Getting that wrong makes
 *    the carousel feel several times too fast or too slow on a phone and looks like a
 *    coefficient bug; `carousel.test.ts` carries a one-pitch round trip through a stage
 *    scale so the conversion is a stated fact rather than a remembered one.
 * 5. **`offsetPx` is the drag's offset from the snapped rest position, in design px.** So
 *    the selected row's index equals `offsetPx / pitch`, and `rowTransform(selected, 0)` is
 *    the identity case the plan's test asks for.
 *
 * # Worklets
 *
 * Every function a component calls from `useDerivedValue` or `useAnimatedStyle` carries a
 * `'worklet'` directive, on the `pose.ts` precedent: the directive is inert under `tsx`, so
 * this file is at once the test's definition and the UI runtime's. Nothing here closes over
 * React state or imports anything, which is the other half of that contract.
 */

/* -------------------------------------------------------------------------- */
/* The wireframe's own numbers                                                */
/* -------------------------------------------------------------------------- */

/**
 * One row's pitch, design px — `song_list.style.row_height_px`, verbatim.
 *
 * A carousel row is exactly as tall as the spec's row and its travel is measured in those
 * rows, so this one number is both the layout's slab height and the unit of the drag.
 */
export const CAROUSEL_ROW_PITCH_PX = 96;

/** `song_list.style.jacket_size_px` — the square jacket inside each row, design px. */
export const CAROUSEL_JACKET_PX = 48;

/**
 * `song_list.style.font_size_px` — the row's title size, design px.
 *
 * The artist line and the level numbers are derived from it rather than typed, so the row's
 * type scale moves with the spec's one number.
 */
export const CAROUSEL_ROW_FONT_PX = 24;

/**
 * How many rows the spec draws, and how many songs the build ships.
 *
 * `song_list.rows` has four entries and `SONG_IDS` has four ids; `carousel.test.ts` asserts
 * both against the file and against `@/assets/types`, so a fifth song is caught here rather
 * than producing a carousel whose travel is measured in the wrong unit.
 */
export const CAROUSEL_ROW_COUNT = 4;

/** `available_difficulty_dots.style.diameter_px` — the availability dot's diameter, design px. */
export const DIFFICULTY_DOT_DIAMETER_PX = 22;

/** `available_difficulty_dots.style.gap_px` — the space between two dots, design px. */
export const DIFFICULTY_DOT_GAP_PX = 10;

/* -------------------------------------------------------------------------- */
/* The fan                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The furthest a receding row slides toward the disk, design px — **derived, not picked**.
 *
 * `song_list` starts at `x: 14` and `dj_disk_edge` at `x: 10`; on the 1600 px reference canvas
 * that is `(14 − 10) × 16 = 64` design px. A row at full fan therefore lands with its own left
 * edge exactly on the disk's left edge — it slides *over* the disk's arcs, which is what
 * "receding toward the left disk edge" draws, and it cannot run past the disk into the card's
 * margin. The card itself starts at `x: 9`, i.e. 80 design px left of the list, so the cap is
 * strictly inside the card and a row can never leave it.
 *
 * `carousel.test.ts` re-derives both distances from the spec, so this constant is a
 * transcription of a relation rather than a sixth invented number.
 */
export const CAROUSEL_FAN_MAX_SHIFT_PX = 64;

/**
 * The signed distance at which the fan is at full travel — one row fewer than the list's
 * length, since that is the furthest a row can ever be from the selected one.
 *
 * Using the list's own geometry rather than a hand-picked "3" means adding a fifth song widens
 * the fan automatically instead of leaving the outermost row short of the disk.
 */
export const CAROUSEL_FAN_REFERENCE_ROWS = CAROUSEL_ROW_COUNT - 1;

/**
 * How small a receded row gets: `scale = 1 − CAROUSEL_ROW_SCALE_FALLOFF × (|d| / reference)`.
 *
 * 0.14 at the outermost row. Deliberately gentle — the row still has to be read and tapped, and
 * the spec's `font_size_px: 24` is what makes a row legible at all on a phone stage.
 */
export const CAROUSEL_ROW_SCALE_FALLOFF = 0.14;

/**
 * How far a receding row is allowed to lean, degrees, at full travel.
 *
 * `song_list` says the rows are "angled slightly"; 3.5° is slight — enough that the four rows
 * read as a fan rather than a stack, small enough that a 96 px row's corners do not collide.
 */
export const CAROUSEL_ROW_MAX_ROTATION_DEG = 3.5;

/**
 * A receded row's floor opacity.
 *
 * A fan that faded its outer rows to zero would be a fan with two visible rows, and a row at
 * zero opacity is a row that is still tappable but cannot be seen — the worst of both. The floor
 * keeps "further away" a depth cue instead of a disappearance.
 */
export const CAROUSEL_ROW_OPACITY_MIN = 0.55;

/** The disk's rotation per row of travel, degrees — one row, one constant angle. */
export const DISK_DEG_PER_ROW = 28;

/* -------------------------------------------------------------------------- */
/* Snapping                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the release speed, design px/s, at or above which a drag reads as a *fling*
 * and moves the selection one row in the direction it was travelling rather than to the nearest
 * row.
 *
 * 520 design px/s is about five rows a second — a deliberate flick rather than the tail of an
 * ordinary drag. Below it the nearest row wins with ties toward travel, which is the behaviour
 * that makes a slow drag feel like it always lands where the eye expects.
 */
export const CAROUSEL_FLING_VELOCITY_PX_PER_S = 520;

/**
 * `Tuning choice:` how long a one-row settle takes, ms, and the floor and ceiling on it.
 *
 * The duration is proportional to the distance travelled — a long drag that snapped two rows
 * away should not arrive as fast as a tap on the adjacent row — clamped so it is never
 * instantaneous and never feels stuck. 140 ms per row is the `withTiming` default's neighbourhood
 * and is a settle, not an animation the player waits for.
 */
export const CAROUSEL_SETTLE_MS_PER_ROW = 140;

/** The shortest settle, ms — a tap on the row directly above or below. */
export const CAROUSEL_SETTLE_MS_MIN = 120;

/** The longest settle, ms — the far end of the list to the other. */
export const CAROUSEL_SETTLE_MS_MAX = 320;

/* -------------------------------------------------------------------------- */
/* The row's transform                                                        */
/* -------------------------------------------------------------------------- */

/** What one row's animated style is built from. Degrees, design px. */
export type RowTransform = {
  readonly translateX: number;
  readonly translateY: number;
  readonly scale: number;
  readonly rotateDeg: number;
  readonly opacity: number;
};

/** Clamp that survives `NaN` — the drag's accumulation should never produce one, but a style
 * must not be handed `NaN` either, because React Native silently drops the whole transform. */
function clamp(value: number, min: number, max: number): number {
  'worklet';
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

/**
 * The sign of a number, as `-1` / `0` / `1`.
 *
 * Written out rather than `Math.sign` because the UI runtime's `Math` is the part of the
 * worklet sandbox with the [subtle gaps](https://docs.swmansion.com/react-native-reanimated/docs/guides/worklets/),
 * and three characters is cheaper than finding out on a device. `-0` is not a case worth
 * distinguishing here: a row exactly on the selection does not lean either way.
 */
function signOf(value: number): number {
  'worklet';
  if (!Number.isFinite(value) || value === 0) return 0;
  return value > 0 ? 1 : -1;
}

/**
 * The continuous position, in rows, for an offset in design px.
 *
 * Trivial, and here rather than in the screen so the division by the pitch has one home: the
 * pitch is the carousel's unit and a second `/ 96` somewhere is a second chance to divide by a
 * different number.
 */
export function rowPositionOf(offsetPx: number): number {
  'worklet';
  return offsetPx / CAROUSEL_ROW_PITCH_PX;
}

/** The offset, in design px, of a settled row — the inverse of {@link rowPositionOf}. */
export function offsetOfRow(position: number): number {
  'worklet';
  return position * CAROUSEL_ROW_PITCH_PX;
}

/**
 * One row's transform, for a drag sitting `offsetPx` design px from its snapped rest position.
 *
 * Everything is a function of `d`, the row's signed distance from the *continuous* selection:
 *
 * - **`translateY = d × pitch`** — the rows are a strip. Vertical spacing is the spec's
 *   `row_height_px` exactly, not compressed: four 96 px rows are 384 design px of a 420 px list
 *   box, so there is no room to fan them vertically without dropping below the spec's own row
 *   height, and an overlapping row would hide the level numbers the spec draws in it. The fan is
 *   horizontal, which is also what "receding toward the left disk edge" describes.
 * - **`translateX = −max × (|d| / reference)`**, clamped, so the furthest row lands exactly on the
 *   disk's left edge (see {@link CAROUSEL_FAN_MAX_SHIFT_PX}) and the selected row sits at its
 *   rest position.
 * - **`scale`** shrinks with `|d|`, **`rotateDeg`** leans with the *sign* of `d` so the two sides
 *   of the selected row tilt in opposite directions, and **`opacity`** dims to a floor.
 *
 * At `offsetPx === 0`, the row at `index === selected` is identity: no translate, scale 1, no
 * rotation, full opacity.
 */
export function rowTransform(index: number, offsetPx: number): RowTransform {
  'worklet';
  const d = index - rowPositionOf(offsetPx);
  const distance = Math.abs(d);
  const travel = clamp(distance / CAROUSEL_FAN_REFERENCE_ROWS, 0, 1);

  return {
    // `travel > 0` rather than a bare product: `-64 * 0` is `-0`, and a row at rest must be the
    // *identity* transform, which is what the plan's own test asks for. `-0` is equal to `0` for
    // React Native but not for `Object.is`, which is what a strict test compares with.
    translateX: travel > 0 ? -CAROUSEL_FAN_MAX_SHIFT_PX * travel : 0,
    translateY: d * CAROUSEL_ROW_PITCH_PX,
    scale: 1 - CAROUSEL_ROW_SCALE_FALLOFF * travel,
    rotateDeg: CAROUSEL_ROW_MAX_ROTATION_DEG * signOf(d) * travel,
    opacity: 1 - (1 - CAROUSEL_ROW_OPACITY_MIN) * travel,
  };
}

/**
 * The disk's rotation, degrees, from the same offset.
 *
 * One row of travel is exactly {@link DISK_DEG_PER_ROW} degrees, so the disk's motion is
 * proportional to the list's — the disk is not spinning on its own clock, it is the list's
 * position drawn a second way, which is what makes it read as the thing the rows come out of.
 */
export function diskRotationDeg(offsetPx: number): number {
  'worklet';
  return rowPositionOf(offsetPx) * DISK_DEG_PER_ROW;
}

/**
 * One jacket's weight in the preview's cross-fade, for a drag at `offsetPx`.
 *
 * A tent function: `1 − |d|`, floored at zero. Two properties fall out of that shape and both
 * are what a cross-fade needs — the weights **sum to 1** over all rows at every position, so the
 * preview is never dimmer mid-drag than at rest, and **exactly two** are non-zero during a
 * transition, so nothing fades from one song to another through a third.
 *
 * All four jackets are stacked and faded rather than two being swapped: swapping `source` needs
 * React to re-render at the moment the pair changes, which a 60 Hz drag would do once per
 * crossing for no visual gain. The images are already decoded by the row thumbnails, so stacking
 * four costs nothing.
 */
export function jacketOpacity(index: number, offsetPx: number): number {
  'worklet';
  return clamp(1 - Math.abs(index - rowPositionOf(offsetPx)), 0, 1);
}

/* -------------------------------------------------------------------------- */
/* Snapping                                                                   */
/* -------------------------------------------------------------------------- */

/** An integer row index inside the list — the one clamp every settled answer goes through. */
export function settleIndex(index: number, rowCount: number): number {
  'worklet';
  if (!(rowCount > 0) || !Number.isFinite(index)) return 0;
  return clamp(Math.round(index), 0, rowCount - 1);
}

/** A drag's position held inside the list's ends. Used on every move, so it is its own function. */
export function clampPosition(position: number, rowCount: number): number {
  'worklet';
  if (!(rowCount > 0) || !Number.isFinite(position)) return 0;
  return clamp(position, 0, rowCount - 1);
}

/**
 * Where a release should settle: the row the drag lands on, given a release velocity.
 *
 * `velocity` is in **design px per second of the offset** — positive when the drag is
 * travelling toward later rows, negative toward earlier ones. The screen produces it by
 * negating the finger's `dy`, because a finger moving up increases the offset.
 *
 * Two regimes, and the boundary between them is inclusive:
 *
 * - **A fling** (`|velocity| ≥ CAROUSEL_FLING_VELOCITY_PX_PER_S`) moves to the *adjacent* row in
 *   its direction, measured from `floor(position)` — so from `1.4` and from `1.6` a rightward
 *   fling both settle on `2`, never on `3`. That is the whole point of a fling: it advances the
 *   selection by one, whether the drag got most of the way there or barely started.
 * - **Anything slower** snaps to the nearest row, with an exact tie going to the direction of
 *   travel (and, at zero velocity, forward — a tie has no direction to prefer).
 *
 * The answer is then clamped into the list, and it is always an integer.
 */
export function snapTo(position: number, velocity: number, rowCount: number): number {
  'worklet';
  if (!(rowCount > 1)) return 0;

  const held = clampPosition(position, rowCount);
  const speed = Number.isFinite(velocity) ? velocity : 0;

  if (Math.abs(speed) >= CAROUSEL_FLING_VELOCITY_PX_PER_S) {
    const next = speed > 0 ? Math.floor(held) + 1 : Math.ceil(held) - 1;
    return clamp(next, 0, rowCount - 1);
  }

  const lower = Math.floor(held);
  const fraction = held - lower;
  if (fraction === 0) return clamp(lower, 0, rowCount - 1);
  if (fraction > 0.5) return clamp(lower + 1, 0, rowCount - 1);
  if (fraction < 0.5) return clamp(lower, 0, rowCount - 1);
  return clamp(speed >= 0 ? lower + 1 : lower, 0, rowCount - 1);
}

/**
 * Which tier a difficulty arrow lands on, `step` places from `index`, wrapping both ways.
 *
 * The arrows exist because a strip of four medallions gives no way to move *one* step at a glance,
 * and the reported defect was worse than a missing arrow: the one chevron that existed pointed
 * **left** and called a `next` that added one, so the only affordance on the screen moved the
 * selection the opposite way to the way it drew.
 *
 * The sign convention is therefore the whole contract, and it is the reading a player has:
 * **the arrow points along the strip**. Left is one tier easier (`index − 1`), right is one tier
 * harder (`index + 1`), because `DIFFICULTY_IDS` is ordered `easy → expert` and the medallions are
 * drawn in that order.
 *
 * Wrapping rather than clamping is the phase-6 deviation-5 decision, kept: a chevron that does
 * nothing at one end is the dead control §3.1 forbids, and the medallions remain the direct path to
 * any tier. An unknown index or an empty list answers `0` so a caller can never get `NaN`.
 */
export function stepDifficulty(index: number, step: -1 | 1, tierCount: number): number {
  'worklet';
  if (!(tierCount > 0) || !Number.isFinite(index)) return 0;
  const current = clamp(Math.round(index), 0, tierCount - 1);
  // `+ tierCount` before the second modulo so a step of −1 from 0 lands on the last tier rather
  // than on −1: JavaScript's `%` keeps a negative dividend's sign.
  return (current + step + tierCount) % tierCount;
}

/**
 * How long the settle from `position` to `index` should take, ms.
 *
 * Proportional to the distance travelled so a two-row snap does not arrive as abruptly as a
 * one-row one, clamped to {@link CAROUSEL_SETTLE_MS_MIN}…{@link CAROUSEL_SETTLE_MS_MAX}. This is
 * the only consumer of the settle constants, which is why they are here rather than as numbers
 * in the screen's `withTiming` call.
 */
export function settleDurationMs(position: number, index: number): number {
  'worklet';
  if (!Number.isFinite(position) || !Number.isFinite(index)) return CAROUSEL_SETTLE_MS_MIN;
  const rows = Math.abs(index - position);
  return clamp(rows * CAROUSEL_SETTLE_MS_PER_ROW, CAROUSEL_SETTLE_MS_MIN, CAROUSEL_SETTLE_MS_MAX);
}
