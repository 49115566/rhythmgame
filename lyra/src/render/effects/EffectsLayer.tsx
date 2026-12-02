/**
 * The effects layer — phase 9, milestones 2 and 3.
 *
 * `bursts.ts` and `breakStar.ts` decide; this file draws. A burst is a ring at the note's target
 * plus `BURST_SPARKS` sparks flying off it; the break star is one five-point path at the playfield
 * centre that charges before a break and expands to the rim when it is hit. Every number that
 * changes per frame comes from one of those two pure modules rather than from here — exactly the
 * split `layout.ts`/`NoteSprite.tsx` already makes, and for the same reason: a component that
 * imports Skia cannot be loaded by `node --test`, so the arithmetic has to live where a test can
 * import it.
 *
 * # It is a sibling of the playfield, never a prop through it
 *
 * `playfield.test.ts` fails if `Playfield.tsx` or `songPalette.ts` so much as mentions
 * `songTime`, `useDerivedValue` or `Judgement`, and that guard is the reason this layer is
 * mounted by `app/game.tsx` inside the same `<Group transform>` as `<NoteLayer>` — after it, so
 * a spark draws over the note that made it. It takes a clock, a table of bursts, the run's break
 * times and the instant a break was judged, and **decides nothing**: no palette, no session, no
 * diagnostics, no assets, no judgement vocabulary.
 *
 * The judged break reaches this file as **one number** (`breakJudgeMs`, `NaN` for "none yet")
 * rather than as a `Judgement`, which is the point: the layer does not need to know what a
 * judgement is to draw a star, and `app/game.tsx` has already decided which notes get one.
 *
 * # One clock, read on the UI runtime
 *
 * There is **no `useFrameCallback` here**. `useSongClock` owns the run's single anchor (decision
 * 2: one anchor, two readers — the worklet-driven renderer and the JS-thread judge), and a
 * second per-frame worklet would be a second time source that could disagree with the notes.
 * Every derived value below reads the same `songTime` shared value `NoteSprite` reads, which is
 * also what makes a pause freeze the effects for free: the run is frozen, so the effect freezes.
 *
 * # Why the table is read *inside* the worklet
 *
 * A spawn is a JS-thread write to a shared value, and a shared-value write does **not** re-render
 * React. So a slot's position, colour and seed cannot be props — a prop computed at render time
 * would be one burst stale for the frame it first appears. Everything positional is read from
 * `bursts.value[slot]` inside the derived value, and only the slot index (a constant) is a prop.
 * The break star is the same shape: its judged instant is a shared value, read in the worklet.
 *
 * # Why the child count is a constant, and whose constant it is
 *
 * `EFFECT_BUDGET.burstSlots` children are mounted once and never added to or removed, and the star
 * is one more fixed node. A `bursts.map(…)` or a `bursts.length && …` would make the number of hooks
 * depend on data, which React forbids, and the failure is a crash on the frame a burst arrives rather
 * than anything a type can catch. The cost is the honest one: `effectDrawableCount()` nodes always
 * mounted — 24 × (1 ring + `BURST_SPARKS` sparks) + 1 star path, so **145** — drawing at radius 0
 * when their slot is empty and when no break is charging.
 *
 * **The count is the budget's, not this file's** (phase 9, milestone 9). It used to be
 * `bursts.ts#BURST_SLOTS` read straight into `Array.from`, which meant the ring buffer's size and
 * the layer's node count were the same number only because one literal was written twice. `budget.ts`
 * now owns it, derives it from the charts, and `budget.test.ts` asserts the layer mounts that number
 * and that the ring buffer is sized from it — so a change to either is a failing test rather than a
 * table that drops bursts nothing draws.
 *
 * # Plain `Circle` nodes and one path, and no texture
 *
 * The plan allows `TEXTURES.streak` for the sparks; this draws circles instead. `useImage` starts
 * a decode per call, so a texture here would be a second PNG decoded beside the note atlas for a
 * mark six design px across, and the layer would then reach the asset registry — the one thing
 * this file is meant to stay out of. The star is a `<Path>` from a string, for the same reason.
 *
 * # The star draws first, under the bursts
 *
 * `bursts.ts` caps a break's ring at `BURST_RING_FRACTION` of the rim *so that the star has the
 * rim to itself*; the star is the reason that cap exists, so it is the thing underneath. A
 * break's sparks then draw over the star rather than being hidden by it, which is what makes a
 * hit read as an impact on the star rather than as two unrelated marks.
 */

import { memo, useCallback } from 'react';
import { useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Circle, Group, Path, select } from '@shopify/react-native-skia';

import { EFFECT_BUDGET } from './budget';
import {
  BURST_COLOUR,
  BURST_RING_STROKE_PX,
  BURST_SPARK_REACH,
  BURST_SPARKS,
  burstOpacity,
  burstRadiusPx,
  sparkOffset,
  sparkRadiusPx,
  spawnBurst,
  type Burst,
} from './bursts';
import {
  BREAK_STAR_COLOUR,
  BREAK_STAR_UNIT_PATH,
  breakStarFrame,
  breakStarStrokeUnit,
  type BreakStarFrameInput,
} from './breakStar';

/**
 * A slot's burst, or `undefined` when the table has not reached it.
 *
 * **`'worklet'` is load-bearing, not decoration.** Both `useDerivedValue`s below call this on the
 * UI runtime, and the Babel worklets plugin captures it into each worklet's `__closure` by
 * reference — a plain function is not callable there, so its absence is a red box the moment the
 * layer mounts. It is the exact failure `bursts.ts`'s and `breakStar.ts`'s headers describe for
 * `hitRadiusPxFor` and `BURST_PEAK_RADIUS_PX`, applied to the one function written in this file:
 * the ones those headers warn about live behind a directive in their own module, while this one
 * was never given one. Nothing in Node can see the difference — the directive is a bare string
 * expression `tsx` strips — so `workletCalls.test.ts` scans for it instead.
 */
function burstAt(slots: readonly Burst[], slot: number): Burst | undefined {
  'worklet';
  return slots[slot];
}

/**
 * The run's burst table, and the one way to add to it.
 *
 * Lives here rather than in `app/game.tsx` so the shared value's type is written once, beside its
 * only reader — and so the route gains one hook call and one `spawn` rather than a table, a
 * buffer policy and a `readonly` array type.
 *
 * `spawn` **assigns a new array**: an in-place `push` on `bursts.value` is invisible to the UI
 * runtime, and the burst would simply never draw. `spawnBurst` returning `{slots, dropped}` and
 * this ignoring `dropped` is deliberate — the drop count is milestone 7's budget instrument, and
 * there is nothing honest to do with it yet.
 */
export function useBursts(): {
  bursts: SharedValue<readonly Burst[]>;
  spawn: (burst: Burst) => void;
} {
  const bursts = useSharedValue<readonly Burst[]>([]);

  const spawn = useCallback(
    (burst: Burst) => {
      bursts.value = spawnBurst(bursts.value, burst).slots;
    },
    [bursts],
  );

  return { bursts, spawn };
}

/**
 * The run's judged break — which break has been hit, and when.
 *
 * One `SharedValue<number>` holding **song time** of the last judged break, or `NaN` for "no break
 * judged yet". `NaN` rather than `undefined` because this repository uses it as the absent-instant
 * idiom (`alphaAt`, `burstFor`) and because a shared value's writes are cheaper than an optional
 * type's narrowing on the UI runtime.
 *
 * Lives here, beside its only reader, for `useBursts`' reason: the type is written once, and the
 * route gains one hook call and one guarded write rather than a state machine. A restart remounts
 * `GameSession`, so the latch clears with the run — a second run cannot expand on the first's hit.
 *
 * **Not the note's instant, the *judged* instant**, and they differ: the player may hit a break up
 * to 215 ms early or late (Easy's `bad` window), and `breakStar.ts` draws the expansion from the
 * moment the hit was registered. The star therefore starts moving when the player earned it, which
 * is the whole distinction between feedback and scenery.
 */
export function useBreakStar(): {
  breakJudgeMs: SharedValue<number>;
  judgeBreak: (atMs: number) => void;
} {
  const breakJudgeMs = useSharedValue(Number.NaN);

  const judgeBreak = useCallback(
    (atMs: number) => {
      if (!Number.isFinite(atMs)) return;
      breakJudgeMs.value = atMs;
    },
    [breakJudgeMs],
  );

  return { breakJudgeMs, judgeBreak };
}

/**
 * The effects layer.
 *
 * `scale` is deliberately **not** a prop: this mounts inside `app/game.tsx`'s
 * `transform={[{ scale: metrics.scale }]}` group, like `NoteSprite`, so every number here is a
 * design-px number and a scale prop would be unused.
 *
 * `memo`-wrapped for `NoteLayer`'s reason: the route re-renders every frame, and `songTime`,
 * `bursts` and `breakJudgeMs` are all a shared value's identity — so the layer mounts once per
 * run and all of its motion happens on the UI runtime. `breakTimesMs` is an array, so it has to be
 * a stable identity from the route: `app/game.tsx` memoises it on `runSong`, which is frozen at
 * mount, so it is three numbers computed once.
 */
export const EffectsLayer = memo(function EffectsLayer({
  songTime,
  bursts,
  breakJudgeMs,
  breakTimesMs,
  breakAnchor,
}: {
  /** Song position in ms, written by the audio clock every frame. */
  songTime: SharedValue<number>;
  /** The run's burst table, from `useBursts`. Written once per judged note. */
  bursts: SharedValue<readonly Burst[]>;
  /** Song time of the last judged break, from `useBreakStar`; `NaN` for "none yet". */
  breakJudgeMs: SharedValue<number>;
  /** Every break note's instant, from `breakNoteTimesMs`. Fixed for the run. */
  breakTimesMs: readonly number[];
  /**
   * The point the rim is drawn at: the run's break note target, from `breakStarAnchor`.
   *
   * Two numbers rather than a prop of their own type, for `NoteSprite`'s reason — a worklet that
   * closed over an object would deep-copy it to the UI runtime, while two numbers are free. This is
   * the *device* layout's centre, which is why it cannot be a constant here: the test's guard that
   * neither file types the rim out is the same reason the layer must not compute it.
   */
  breakAnchor: { x: number; y: number };
}) {
  return (
    <Group>
      {/*
       * The star **first**, so the bursts draw over it: `bursts.ts` caps a break's ring at 0.9 of
       * the rim explicitly so this star has the rim to itself, and a hit's sparks landing on top
       * of it is what reads as an impact on the star rather than two unrelated marks.
       */}
      <BreakStar
        songTime={songTime}
        breakJudgeMs={breakJudgeMs}
        breakTimesMs={breakTimesMs}
        anchorX={breakAnchor.x}
        anchorY={breakAnchor.y}
      />
      {Array.from({ length: EFFECT_BUDGET.burstSlots }, (_, slot) => (
        <BurstSlot key={slot} slot={slot} songTime={songTime} bursts={bursts} />
      ))}
    </Group>
  );
});

/**
 * The break supernova: one path at the playfield centre, charging before a break and expanding to
 * the rim when it is hit.
 *
 * Every number comes from `breakStarFrame`, which owns the whole composition — the charge, the
 * expansion, the precedence between them and the window that decides whether either is drawn. This
 * component is deliberately thinner than a `BurstSlot`: there is one star, it does not move, and
 * its only per-frame state is a radius and an opacity.
 *
 * **The unit path is scaled, not rebuilt.** `BREAK_STAR_UNIT_PATH` is a module-level constant, so
 * the derived value returns a `transform` and Skia scales one immutable string sixty times a second
 * rather than allocating a path. `breakStarStrokeUnit` divides the outline's width by that same
 * scale, because Skia multiplies a stroked path's width by the group transform — without it a 3 px
 * outline would be a hairline at the rim and invisible at the base radius.
 *
 * The anchor arrives as two numbers from the route's frozen `runSong`, which is where
 * `breakStarAnchor` reads the break note's `target` — the same `layout.centre` `Playfield.tsx`
 * draws the rim at. Keeping the anchor out of this file is what lets the layer go on deciding
 * nothing about geometry.
 */
const BreakStar = memo(function BreakStar({
  songTime,
  breakJudgeMs,
  breakTimesMs,
  anchorX,
  anchorY,
}: {
  songTime: SharedValue<number>;
  breakJudgeMs: SharedValue<number>;
  breakTimesMs: readonly number[];
  anchorX: number;
  anchorY: number;
}) {
  const star = useDerivedValue(() => {
    /*
     * The input is built here, not in a prop: `judgedAtMs` is a shared value's current value and
     * `songTimeMs` changes every frame, so neither can be read at render time without a
     * one-frame-stale star. `songTimeMs` is hoisted into a local so a frame landing between two
     * reads cannot make the radius and the opacity disagree.
     */
    const input: BreakStarFrameInput = {
      breakTimesMs,
      judgedAtMs: breakJudgeMs.value,
      songTimeMs: songTime.value,
    };
    const frame = breakStarFrame(input);

    // Translate first, then scale: the unit path is centred on the origin, so this puts the star's
    // centre on the anchor and its points at `radiusPx` design px from it.
    return {
      transform: [{ translateX: anchorX }, { translateY: anchorY }, { scale: frame.radiusPx }],
      opacity: frame.opacity,
      strokeWidth: breakStarStrokeUnit(frame.radiusPx),
    };
  }, [songTime, breakJudgeMs, breakTimesMs, anchorX, anchorY]);

  return (
    <Group
      transform={select(star, 'transform')}
      opacity={select(star, 'opacity')}
      color={BREAK_STAR_COLOUR}
    >
      <Path path={BREAK_STAR_UNIT_PATH} style="stroke" strokeWidth={select(star, 'strokeWidth')} />
    </Group>
  );
});

/**
 * One slot: the ring, and its sparks.
 *
 * The ring draws as a stroked circle growing out of the target; each spark is a filled circle
 * flying outward while it shrinks. Both come from `bursts.ts`'s ramps — this component decides
 * nothing.
 *
 * An empty slot derives zeros, so it draws a zero-radius circle at the origin at opacity 0. That
 * is cheaper than a conditional mount and is the point of the fixed slot count: the hook order
 * never moves.
 */
const BurstSlot = memo(function BurstSlot({
  slot,
  songTime,
  bursts,
}: {
  slot: number;
  songTime: SharedValue<number>;
  bursts: SharedValue<readonly Burst[]>;
}) {
  /*
   * The ring, the slot's colour and its fade, in one derived value.
   *
   * `bursts.value[slot]` is read here rather than passed in: see the header. `songTimeMs` is
   * hoisted into a local so the ramp calls below cannot each read a different value if a frame
   * lands between them, and the colour is derived for the same reason the position is — the slot's
   * burst changes without a React render, so a colour read at render time would paint the previous
   * burst's tier over this one for a frame.
   */
  const ring = useDerivedValue(() => {
    const burst = burstAt(bursts.value, slot);
    if (burst === undefined) return { cx: 0, cy: 0, r: 0, opacity: 0, colour: '#000000' };

    const songTimeMs = songTime.value;
    return {
      cx: burst.x,
      cy: burst.y,
      r: burstRadiusPx(burst, songTimeMs),
      opacity: burstOpacity(burst, songTimeMs),
      colour: BURST_COLOUR[burst.judgement],
    };
  }, [bursts, songTime, slot]);

  return (
    <Group opacity={select(ring, 'opacity')} color={select(ring, 'colour')}>
      <Circle
        cx={select(ring, 'cx')}
        cy={select(ring, 'cy')}
        r={select(ring, 'r')}
        style="stroke"
        strokeWidth={BURST_RING_STROKE_PX}
      />
      {Array.from({ length: BURST_SPARKS }, (_, spark) => (
        <BurstSpark key={spark} slot={slot} spark={spark} songTime={songTime} bursts={bursts} />
      ))}
    </Group>
  );
});

/**
 * One spark.
 *
 * A separate component rather than a loop of `useDerivedValue` calls, because each spark needs
 * its own derived value: `select` binds one key per prop, and a spark's position and radius are
 * different numbers. The count is `BURST_SPARKS`, a constant, so the tree's shape is static in the
 * sense that matters — nothing here depends on the run.
 *
 * The spark's direction is a unit vector from the burst's seed (`sparkOffset`), scaled by the
 * ring's *current* radius, so the spray opens as the ring grows rather than racing ahead of it,
 * and two hits of one tier do not draw the same star. The position arithmetic is composed here on
 * the UI runtime from numbers the pure module supplies.
 */
const BurstSpark = memo(function BurstSpark({
  slot,
  spark,
  songTime,
  bursts,
}: {
  slot: number;
  spark: number;
  songTime: SharedValue<number>;
  bursts: SharedValue<readonly Burst[]>;
}) {
  const live = useDerivedValue(() => {
    const burst = burstAt(bursts.value, slot);
    if (burst === undefined) return { cx: 0, cy: 0, r: 0 };

    const songTimeMs = songTime.value;
    const reach = burstRadiusPx(burst, songTimeMs) * BURST_SPARK_REACH;
    const { dx, dy } = sparkOffset(burst, spark);

    return {
      cx: burst.x + dx * reach,
      cy: burst.y + dy * reach,
      r: sparkRadiusPx(burst, songTimeMs),
    };
  }, [bursts, songTime, slot, spark]);

  return <Circle cx={select(live, 'cx')} cy={select(live, 'cy')} r={select(live, 'r')} />;
});
