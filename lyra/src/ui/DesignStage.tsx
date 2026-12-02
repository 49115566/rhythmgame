import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DESIGN_CANVAS, DESIGN_STAGE_ASPECT } from '@/design/canvas';
import type { Pct } from '@/game/geometry';
import { fitFor } from './screenShell';
import { computeStageRect, deviceAspect } from './stageMetrics';
import type { Insets, StageMetrics, WindowSize } from './stageMetrics';
import { colors } from './theme';

/**
 * The design stage.
 *
 * `project-description.md` §3.8: the specs are a 1600×1000 (16:10) landscape
 * canvas but an iPhone in landscape is ~19.5:9. The app therefore keeps every
 * `bounds_pct` a percentage **of a canvas** — `1600` is still where `x: 27` means `432` —
 * while the stage it draws on is the phone's own safe area.
 *
 * # The default is the device's shape, and that is a bug fix
 *
 * This used to default to a fixed 16:10 stage, which letterboxed every menu into the middle of a
 * ~19.5:9 phone with black bars above and below — the reported *"the page contents are contained in
 * a rounded green box, but the box does not take up the whole screen"*, in its first of two causes.
 * Gameplay and, later, Start passed `aspect={deviceAspect(...)}` and filled the phone; the other
 * seven screens passed nothing and did not.
 *
 * So the **default** is now {@link deviceAspect} `(window, insets)`: the stage `is` the safe area on
 * every route that does not ask for something else, which is every menu. Passing an explicit
 * `aspect` still works and is what a fixed-shape caller wants; nothing passes one today, because
 * filling the phone is now the default rather than a per-screen opt-in that six screens forgot.
 *
 * # Why the canvas is still 16:10 even though the stage is not
 *
 * Two rectangles, and keeping them apart is the whole of this component's correctness:
 *
 * - **The stage** is the phone's safe area — `stageWidth × stageHeight`. It fills the screen and it
 *   clips.
 * - **The canvas** is the wireframe's `1600 × 1000` grid a `bounds_pct` is a percentage *of*;
 *   `menuRect` converts against it and multiplies by `scale`.
 *
 * A fitted menu draws on `DESIGN_CANVAS`, *not* on a canvas derived from the phone's aspect, and
 * that is a measured decision rather than an oversight. Giving the pct grid the phone's own shape
 * stretches every rect horizontally by the ratio of the two aspects: a card whose wireframe
 * proportions are `2.01 : 1` becomes `2.71 : 1`, a 31 % stretch that turns round corners into
 * ellipses and makes every text box wider than the type it holds. That variant was built and
 * rejected in this pass; `screenShell.test.ts` pins the canvas's shape so it cannot come back.
 *
 * The stage being wider than the canvas is therefore the shell fit's job: `screenShell.ts#fitFor`
 * maps the drawing onto the stage with **one uniform scale**, so proportions survive and the card
 * grows to fill the phone. `scale` stays `stageHeight / canvas.height` as `computeStageRect`
 * specifies, so one design px is the same number of screen px vertically on every phone.
 *
 * It exists in milestone 2 so every `bounds_pct` consumer in later phases has one place to scale
 * from.
 *
 * `DESIGN_CANVAS` and `DESIGN_STAGE_ASPECT` now live in `@/design/canvas`, a
 * module with no React Native import, so pure geometry can be tested in Node.
 * They are re-exported here so existing `@/ui/DesignStage` importers keep
 * working.
 */

export { DESIGN_CANVAS, DESIGN_STAGE_ASPECT };

/**
 * The stage arithmetic now lives in `@/ui/stageMetrics`, a module with **no React Native
 * import**, and is re-exported here so every existing `@/ui/DesignStage` importer keeps
 * working.
 *
 * It moved in milestone 6 for exactly the reason `@/design/canvas` moved in milestone 1:
 * the input layer converts a touch's stage px into design px by dividing by
 * `StageMetrics.scale`, and the test proving that round trip runs in Node — where a file
 * importing `react-native` cannot be loaded. One definition, two doors.
 */
export { computeStageRect };
export type { Insets, StageMetrics, WindowSize };

export type DesignStageProps = {
  /**
   * Render prop rather than plain children: the stage size and `scale` are only
   * known after measurement, and later phases (milestone 3's `bounds_pct`
   * helper) need those numbers without measuring a second time.
   */
  children: (metrics: StageMetrics) => React.ReactNode;
  /**
   * The stage's aspect ratio — **optional, defaulting to the safe area's own shape**.
   *
   * See the header: the default fills the phone, which is what stops every menu letterboxing into
   * the middle of a ~19.5:9 screen. Passing a value still works for a caller that wants a fixed
   * shape.
   */
  aspect?: number;
  /**
   * The screen's rects that must fill the phone — its card, or both cards on Shop and Settings.
   *
   * `layout` is the screen's own `menuLayout` table and `keys` names the rects that define "the
   * page contents"; `screenShell.ts#fitFor` unions them and maps that union onto a near-full-bleed
   * shell. Every other rect the screen draws moves with the same map, so the drawing keeps its
   * exact relative geometry and simply grows.
   *
   * **Why the fit is baked into the metrics rather than applied as a view transform.** `menuRect`
   * is called ~140 times across the nine menu screens, and every one of those numbers is audited
   * against the committed wireframe. Handing the children a metrics whose `canvas` is the union's
   * scale-up and whose wrapper carries the origin means not one call site changes: `menuRect` is
   * still `pct → canvas → stage px`, applied to a canvas that is `fit.scale` times bigger. A
   * compositor `transform: [{ scale }]` would be one line, but it rasterises text at the pre-scale
   * size and a menu is mostly text — it would trade an empty margin for a blurry label. Baking the
   * scale in makes the fonts, the card radius and the hit rects all genuinely that much bigger.
   */
  shell?: {
    readonly layout: Readonly<Record<string, Pct>>;
    readonly keys: readonly string[];
  };
};

/**
 * DesignStage must be the **root element of a screen**, inside a
 * `SafeAreaProvider` (it is, via `app/_layout.tsx`). It measures the window
 * itself with `useWindowDimensions()` and the insets with
 * `useSafeAreaInsets()`, so nesting it inside a padded or partially-sized
 * container would give it the wrong available area. If a later phase needs that,
 * add explicit `window`/`insets` props rather than relying on context.
 *
 * `useSafeAreaInsets()` can legitimately be zero for the first frame before the
 * provider has metrics, so the stage briefly equals the full window and then
 * snaps to size. That is harmless and self-correcting — but it is why nothing
 * else should capture stage metrics once at mount; read them from the render
 * prop each render.
 */
export function DesignStage({ children, aspect, shell }: DesignStageProps) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The device's own shape by default — see the header. `deviceAspect` falls back to 16:10 while
  // the insets are still unmeasured, so the first frame is the shipped stage and corrects itself.
  const stage = computeStageRect(window, insets, aspect ?? deviceAspect(window, insets));

  /*
   * Two different rectangles, and keeping them apart is the whole of this milestone's correctness.
   *
   * - **The stage** is the phone's safe area: `stage.stageWidth × stage.stageHeight`, which is what
   *   fills the screen and what clips.
   * - **The canvas** is the wireframe's 16:10 grid a `bounds_pct` is a percentage *of*. It must stay
   *   16:10 even though the stage does not: a pct grid applied to a 2.17-aspect canvas makes a
   *   2.01-aspect card 2.71 — a 35 % horizontal stretch of every rect, every font box and every
   *   round corner on the screen.
   *
   * So a fitted screen draws on `DESIGN_CANVAS` with `scale = stageHeight / DESIGN_CANVAS.height`
   * (one design px is the same number of screen px vertically, as `computeStageRect` specifies),
   * and the fit below maps the drawing onto the wider stage **uniformly**. Proportions survive;
   * the card grows.
   */
  const shelled =
    shell === undefined
      ? null
      : (() => {
          const canvas = DESIGN_CANVAS;
          const scale = stage.stageHeight / canvas.height;
          if (!(scale > 0)) return null;
          const fit = fitFor(
            shell.layout,
            shell.keys,
            canvas,
            // The stage, in canvas units — see `fitFor`'s `shell` parameter.
            { width: stage.stageWidth / scale, height: stage.stageHeight / scale },
          );
          return { canvas, scale, fit };
        })();

  const stagePadding = {
    paddingTop: insets.top,
    paddingRight: insets.right,
    paddingBottom: insets.bottom,
    paddingLeft: insets.left,
  };

  if (shelled === null) {
    return (
      <View style={styles.letterbox}>
        <View style={[styles.safeArea, stagePadding]}>
          <View style={[styles.stage, { width: stage.stageWidth, height: stage.stageHeight }]}>
            {children(stage)}
          </View>
        </View>
      </View>
    );
  }

  /*
   * The fitted canvas is the wireframe canvas inflated by the fit, passed at the *same* scale — so
   * every `menuRect` call is still `pct → canvas → stage px`, and its answer is exactly
   * `fit.scale` times bigger than the unfitted one. That is what makes a font sized from a rect's
   * height grow with the rect instead of being rasterised small and scaled up.
   */
  const { canvas, scale, fit } = shelled;
  const fittedCanvas = { width: canvas.width * fit.scale, height: canvas.height * fit.scale };
  const fittedMetrics: StageMetrics = {
    ...stage,
    canvas: fittedCanvas,
    scale,
    stageWidth: fittedCanvas.width * scale,
    stageHeight: fittedCanvas.height * scale,
  };

  return (
    <View style={styles.letterbox}>
      <View style={[styles.safeArea, stagePadding]}>
        <View style={[styles.stage, { width: stage.stageWidth, height: stage.stageHeight }]}>
          <View
            style={{
              position: 'absolute',
              left: fit.originX * scale,
              top: fit.originY * scale,
              width: fittedMetrics.stageWidth,
              height: fittedMetrics.stageHeight,
            }}>
            {children(fittedMetrics)}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  letterbox: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.letterbox,
  },
  safeArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    overflow: 'hidden',
  },
});
