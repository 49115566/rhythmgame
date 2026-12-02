/**
 * The hit-burst layer — phase 9, milestone 2.
 *
 * `bursts.ts` decides; this file draws. A burst is a ring at the note's target plus
 * `BURST_SPARKS` sparks flying off it, and every number that changes per frame comes from that
 * pure module rather than from here — exactly the split `layout.ts`/`NoteSprite.tsx` already
 * makes, and for the same reason: a component that imports Skia cannot be loaded by
 * `node --test`, so the arithmetic has to live where a test can import it.
 *
 * # It is a sibling of the playfield, never a prop through it
 *
 * `playfield.test.ts` fails if `Playfield.tsx` or `songPalette.ts` so much as mentions
 * `songTime`, `useDerivedValue` or `Judgement`, and that guard is the reason this layer is
 * mounted by `app/game.tsx` inside the same `<Group transform>` as `<NoteLayer>` — after it, so
 * a spark draws over the note that made it. It takes a clock and a table of bursts and nothing
 * else: no judgement, no session, no diagnostics, no assets.
 *
 * # One clock, read on the UI runtime
 *
 * There is **no `useFrameCallback` here**. `useSongClock` owns the run's single anchor (decision
 * 2: one anchor, two readers — the worklet-driven renderer and the JS-thread judge), and a
 * second per-frame worklet would be a second time source that could disagree with the notes.
 * Every derived value below reads the same `songTime` shared value `NoteSprite` reads, which is
 * also what makes a pause freeze the bursts for free: the run is frozen, so the effect freezes.
 *
 * # Why the table is read *inside* the worklet
 *
 * A spawn is a JS-thread write to a shared value, and a shared-value write does **not** re-render
 * React. So a slot's position, colour and seed cannot be props — a prop computed at render time
 * would be one burst stale for the frame it first appears. Everything positional is read from
 * `bursts.value[slot]` inside the derived value, and only the slot index (a constant) is a prop.
 *
 * # Why the child count is a constant
 *
 * `BURST_SLOTS` children are mounted once and never added to or removed. A `bursts.map(…)` or a
 * `bursts.length && …` would make the number of hooks depend on data, which React forbids, and
 * the failure is a crash on the frame a burst arrives rather than anything a type can catch. The
 * cost is the honest one: `BURST_SLOTS × (1 ring + BURST_SPARKS sparks)` nodes always mounted,
 * drawing at radius 0 when their slot is empty. That number is where milestone 7's budget starts.
 *
 * # Plain `Circle` nodes, and no texture
 *
 * The plan allows `TEXTURES.streak` for the sparks; this draws circles instead. `useImage` starts
 * a decode per call, so a texture here would be a second PNG decoded beside the note atlas for a
 * mark six design px across, and the layer would then reach the asset registry — the one thing
 * this file is meant to stay out of.
 */

import { memo, useCallback } from 'react';
import { useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Circle, Group, select } from '@shopify/react-native-skia';

import {
  BURST_COLOUR,
  BURST_RING_STROKE_PX,
  BURST_SLOTS,
  BURST_SPARK_REACH,
  BURST_SPARKS,
  burstOpacity,
  burstRadiusPx,
  sparkOffset,
  sparkRadiusPx,
  spawnBurst,
  type Burst,
} from './bursts';

/** A slot's burst, or `undefined` when the table has not reached it. */
function burstAt(slots: readonly Burst[], slot: number): Burst | undefined {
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
 * The effects layer.
 *
 * `scale` is deliberately **not** a prop: this mounts inside `app/game.tsx`'s
 * `transform={[{ scale: metrics.scale }]}` group, like `NoteSprite`, so every number here is a
 * design-px number and a scale prop would be unused.
 *
 * `memo`-wrapped for `NoteLayer`'s reason: the route re-renders every frame, and `songTime` and
 * `bursts` are both a shared value's identity — so the layer mounts once per run and all of its
 * motion happens on the UI runtime.
 */
export const EffectsLayer = memo(function EffectsLayer({
  songTime,
  bursts,
}: {
  /** Song position in ms, written by the audio clock every frame. */
  songTime: SharedValue<number>;
  /** The run's burst table, from `useBursts`. Written once per judged note. */
  bursts: SharedValue<readonly Burst[]>;
}) {
  return (
    <Group>
      {Array.from({ length: BURST_SLOTS }, (_, slot) => (
        <BurstSlot key={slot} slot={slot} songTime={songTime} bursts={bursts} />
      ))}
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
