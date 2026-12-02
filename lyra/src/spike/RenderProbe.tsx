import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { runOnJS, useAnimatedReaction, useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { RENDER_BACKEND, type RenderBackend } from '@/config/renderBackend';
import { DESIGN_CANVAS, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';
import {
  LANES,
  NOTE_PERIOD_MS,
  NOTE_RADIUS_INNER,
  NOTE_RADIUS_OUTER,
  NOTE_SPECS,
  PLAYFIELD,
  PLAYFIELD_CENTRE,
  PLAYFIELD_CORNERS,
  PLAYFIELD_DIAMOND_PATH,
  SPAWN_BOX,
  VANISHING_POINT,
  fitCanvasInto,
  laneById,
  notePosition,
  noteProgress,
  noteRadiusAt,
  type CanvasFit,
  type NoteSpec,
} from './playfield';

/**
 * The render probe: Skia and the SVG fallback, side by side.
 *
 * ## What this screen is for
 *
 * `project-description.md` §5.1 makes Skia the baseline and `react-native-svg`
 * the fallback, and the phase must decide between them on the real phone. With
 * no human in the loop between milestones, both are built here, before the
 * session, so the verdict costs one tap rather than another build turn.
 *
 * Both variants draw **the same design-px coordinates from `./playfield`**: Skia
 * reaches them with a scale `Group`, `react-native-svg` with a `viewBox`, so
 * neither backend re-implements scaling and the comparison is honest.
 *
 * ## Animation verdict (checked this milestone, and committed to)
 *
 * The milestone said "Skia's `useClock`/`useDerivedValue` if the installed build
 * exposes them, Reanimated shared values otherwise". Checked against the
 * installed `@shopify/react-native-skia@2.14.0`:
 *
 * - `useClock` **is** exported, and returns a Reanimated `SharedValue<number>`
 *   in **milliseconds** — it is `useSharedValue(0)` plus
 *   `useFrameCallback(info => clock.value = info.timeSinceFirstFrame)`.
 * - `useDerivedValue` is **not** exported by Skia (its `animation` module has
 *   only `interpolate*` helpers), so it comes from `react-native-reanimated`.
 *
 * **Committed:** Skia's `useClock` + Reanimated's `useDerivedValue` + Skia's
 * `select`. That is the baseline from here on.
 *
 * The SVG variant deliberately does **not** use worklets. Its whole job is to
 * still draw when the Skia/worklet machinery is what failed, so it is driven by
 * a plain JS `requestAnimationFrame` loop and the readout *says* so
 * ("driver: js-rAF"). It is visibly less smooth than Skia. That is the point: a
 * fallback that shares machinery with the thing it replaces diagnoses nothing.
 *
 * An honesty note, printed on screen: neither clock proves anything was
 * **painted**. `useClock` advances even if Skia never draws, and the JS rAF loop
 * advances regardless of both backends. Only visible geometry is proof.
 *
 * ## The Skia import guard
 *
 * `@shopify/react-native-skia` throws at **import time** when the native module
 * is missing (`skia/NativeSetup.js`: "Native RNSkia Module cannot be found!").
 * A top-level import would therefore take the whole route down — including the
 * toggle that exists to survive exactly that failure. So Skia is loaded behind
 * `try/catch`, and a failure degrades to the SVG variant with the exception
 * named on screen instead of a red box.
 */

type SkiaModule = typeof import('@shopify/react-native-skia');

type SkiaLoad = { module: SkiaModule | null; error: string | null; packageVersion: string };

let cachedSkiaLoad: SkiaLoad | null = null;

/** Memoised guarded load. Never throws; a failure is reported, not propagated. */
function loadSkia(): SkiaLoad {
  if (cachedSkiaLoad) return cachedSkiaLoad;

  let packageVersion = 'unknown';
  try {
    // The JS package version is the only version string 2.14.0's public API
    // exposes — there is no `Skia.Version` and no version-named module. Labelled
    // "skia pkg" on screen so nobody records it as a runtime version.
    packageVersion =
      (require('@shopify/react-native-skia/package.json') as { version?: string }).version ?? 'unknown';
  } catch {
    packageVersion = 'unknown';
  }

  try {
    const module = require('@shopify/react-native-skia') as SkiaModule;
    cachedSkiaLoad = { module, error: null, packageVersion };
  } catch (error) {
    cachedSkiaLoad = {
      module: null,
      error: error instanceof Error ? error.message : String(error),
      packageVersion,
    };
  }
  return cachedSkiaLoad;
}

/**
 * `react-native-svg` does not throw on import (no native setup step), so it is
 * required once at module scope rather than per render.
 */
const svg = require('react-native-svg') as typeof import('react-native-svg');

/** Probe-local palette. Deliberately not in `theme.ts`: a probe should not grow
 * the token set phase 3 inherits. */
const palette = {
  lane: 'rgba(94, 224, 192, 0.28)',
  edge: 'rgba(242, 242, 247, 0.55)',
  target: 'rgba(242, 242, 247, 0.65)',
  note: '#5EE0C0',
  okay: '#5EE0C0',
  bad: '#FF6B6B',
} as const;

export type RenderProbeProps = { metrics: StageMetrics };

export function RenderProbe({ metrics }: RenderProbeProps) {
  const skia = useMemo(loadSkia, []);

  // Seeded from the committed constant, then live state. The toggle never
  // writes back to `RENDER_BACKEND`: only milestone 7 flips that, on the
  // device's evidence.
  const [backend, setBackend] = useState<RenderBackend>(RENDER_BACKEND);

  // A missing Skia native module forces the SVG variant. Derived rather than
  // stored, so it cannot drift from the load result.
  const effectiveBackend: RenderBackend = skia.module ? backend : 'svg';

  return (
    <View style={styles.root}>
      <View style={styles.canvasColumn}>
        <CanvasHost backend={effectiveBackend} skia={skia} />
      </View>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>render probe</Text>
        <BackendToggle
          effectiveBackend={effectiveBackend}
          onSelect={setBackend}
          skiaAvailable={skia.module !== null}
        />
        {skia.error ? (
          <Text style={[styles.errorText, { color: palette.bad }]}>
            skia import failed → forced to svg{'\n'}
            {skia.error}
          </Text>
        ) : null}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <Readouts effectiveBackend={effectiveBackend} metrics={metrics} skia={skia} />
        </ScrollView>
      </View>
    </View>
  );
}

/**
 * The toggle, rendered **outside** the canvas host on purpose: when a backend is
 * blank or showing a red box, this must still be tappable. It is the one control
 * the whole milestone exists to provide.
 */
function BackendToggle({
  effectiveBackend,
  onSelect,
  skiaAvailable,
}: {
  effectiveBackend: RenderBackend;
  onSelect: (next: RenderBackend) => void;
  skiaAvailable: boolean;
}) {
  return (
    <View style={styles.toggleRow}>
      {(['skia', 'svg'] as const).map(candidate => {
        const selected = effectiveBackend === candidate;
        const disabled = candidate === 'skia' && !skiaAvailable;
        return (
          <Pressable
            key={candidate}
            accessibilityRole="button"
            accessibilityLabel={`Use the ${candidate} backend`}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onSelect(candidate)}
            style={[
              styles.toggleButton,
              selected && styles.toggleButtonSelected,
              disabled && styles.toggleButtonDisabled,
            ]}>
            <Text
              style={[
                styles.toggleLabel,
                selected && styles.toggleLabelSelected,
                disabled && styles.toggleLabelDisabled,
              ]}>
              {candidate}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Measures its own box with `onLayout` and hands that to whichever backend is
 * active.
 *
 * `onLayout` comes from a wrapping `View`, not from Skia's `Canvas`: that prop
 * is deprecated and non-functional on native in 2.14.0 ("Use `onSize` or
 * `useCanvasSize()` instead"), so a size report read from the canvas would be
 * silent nonsense.
 *
 * This box is smaller than the design stage because the readout panel takes a
 * column, which is why the canvas fit is computed from *this* measurement rather
 * than from `metrics.scale`. The stage metrics are printed too, so both numbers
 * are on screen.
 */
function CanvasHost({ backend, skia }: { backend: RenderBackend; skia: SkiaLoad }) {
  const [box, setBox] = useState({ width: 0, height: 0 });

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox(previous =>
      previous.width === width && previous.height === height ? previous : { width, height },
    );
  }, []);

  const fit = fitCanvasInto(box);

  return (
    <View style={styles.canvasBox} onLayout={onLayout}>
      {backend === 'skia' && skia.module ? (
        <SkiaProbe module={skia.module} fit={fit} />
      ) : (
        <SvgProbe fit={fit} />
      )}
      <View style={styles.sizeBadge} pointerEvents="none">
        <Text style={styles.sizeBadgeText}>
          onLayout {fmt(box.width)} × {fmt(box.height)} · fit {fit.scale.toFixed(3)}
        </Text>
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Skia                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Skia variant. Design-px coordinates straight from `./playfield`; a single
 * `Group` scale performs the whole design-px → box-px conversion, which is the
 * exact job `viewBox` does for the SVG variant.
 *
 * `scale` pivots at the origin in Skia (verified in `skia/types/Matrix4.ts`: no
 * pivot is applied unless one is passed), so scaling by `fit.scale` maps design
 * `(0,0)` to the canvas's `(0,0)`. The letterbox offset is therefore applied by
 * positioning the `Canvas` itself, mirroring how SVG centres its `viewBox` —
 * neither renderer shifts its own coordinates.
 */
function SkiaProbe({ module, fit }: { module: SkiaModule; fit: CanvasFit }) {
  const { Canvas, Group } = module;
  // One clock for all eight notes. `useClock` registers a frame callback, so
  // per-note clocks would mean eight callbacks and eight independent time bases;
  // sharing it gives every note one origin, which is also what a real playfield
  // needs.
  const clock = module.useClock();
  const width = DESIGN_CANVAS.width * fit.scale;
  const height = DESIGN_CANVAS.height * fit.scale;

  return (
    <Canvas
      style={[styles.rendererSurface, { width, height, left: fit.offsetX, top: fit.offsetY }]}>
      <Group transform={[{ scale: fit.scale }]}>
        <StaticGeometry module={module} />
        {NOTE_SPECS.map(spec => (
          <SkiaNote key={spec.id} module={module} spec={spec} clock={clock} />
        ))}
      </Group>
    </Canvas>
  );
}

/** The parts of the playfield that do not move: lanes, diamond, hit targets. */
function StaticGeometry({ module }: { module: SkiaModule }) {
  const { Circle, Path, Line } = module;
  return (
    <>
      {LANES.map(lane => (
        <Line
          key={`lane-${lane.id}`}
          p1={VANISHING_POINT}
          p2={lane.to}
          color={palette.lane}
          strokeWidth={3}
        />
      ))}
      <Path path={PLAYFIELD_DIAMOND_PATH} color={palette.edge} strokeWidth={3} style="stroke" />
      {LANES.map(lane => (
        <Circle
          key={`target-${lane.id}`}
          cx={lane.to.x}
          cy={lane.to.y}
          r={14}
          color={palette.target}
          strokeWidth={3}
          style="stroke"
        />
      ))}
    </>
  );
}

/**
 * One animated note.
 *
 * Everything the worklet touches is a plain number captured at render time — no
 * calls into `./playfield`, because those functions are not worklets and calling
 * one on the UI runtime would throw. `useDerivedValue` returns `{x, y, r}` and
 * Skia's `select` binds one key to one prop, which is why one shared value
 * drives three props instead of three shared values.
 *
 * `useClock` is milliseconds since mount and restarts when this component
 * remounts — which is what switching backends does. Nothing derives a frame
 * count from it; the separate JS counter does that job.
 */
function SkiaNote({
  module,
  spec,
  clock,
}: {
  module: SkiaModule;
  spec: NoteSpec;
  clock: SharedValue<number>;
}) {
  const { Circle, select } = module;
  const lane = laneById(spec.laneId);

  // Hoisted to consts so the worklet closure captures numbers, not objects.
  const fromX = lane.from.x;
  const fromY = lane.from.y;
  const toX = lane.to.x;
  const toY = lane.to.y;
  const phase = spec.phase;

  const note = useDerivedValue(() => {
    const cycles = clock.value / NOTE_PERIOD_MS + phase;
    const u = cycles - Math.floor(cycles);
    return {
      x: fromX + (toX - fromX) * u,
      y: fromY + (toY - fromY) * u,
      r: NOTE_RADIUS_OUTER + (NOTE_RADIUS_INNER - NOTE_RADIUS_OUTER) * u,
    };
  });

  return (
    <Circle
      cx={select(note, 'x')}
      cy={select(note, 'y')}
      r={select(note, 'r')}
      color={palette.note}
      strokeWidth={4}
      style="stroke"
    />
  );
}

/* -------------------------------------------------------------------------- */
/* SVG fallback                                                                */
/* -------------------------------------------------------------------------- */

/** Throttle for the SVG driver. ~30 Hz: reads as motion, but does not flood the
 * bridge from the JS thread. */
const SVG_FRAME_INTERVAL_MS = 33;

/**
 * SVG variant — the fallback, driven by a plain JS `requestAnimationFrame` loop.
 *
 * Deliberately no worklets and no `useAnimatedProps`: if Skia failed because the
 * worklet bridge is broken, an SVG variant built on Reanimated animated props
 * would fail for a neighbouring reason and tell the session nothing. Plain
 * `setState` cannot fail that way. It is slower — visibly so — and the readout
 * says "driver: js-rAF" rather than quietly looking fine.
 */
function SvgProbe({ fit }: { fit: CanvasFit }) {
  const { Svg, Path, Line, Circle } = svg;

  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = 0;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (startRef.current === null) startRef.current = now;
      if (now - last < SVG_FRAME_INTERVAL_MS) return;
      last = now;
      setElapsed(now - startRef.current);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const width = DESIGN_CANVAS.width * fit.scale;
  const height = DESIGN_CANVAS.height * fit.scale;

  return (
    <Svg
      style={[styles.rendererSurface, { width, height, left: fit.offsetX, top: fit.offsetY }]}
      width={width}
      height={height}
      viewBox={`0 0 ${DESIGN_CANVAS.width} ${DESIGN_CANVAS.height}`}>
      {LANES.map(lane => (
        <Line
          key={`lane-${lane.id}`}
          x1={VANISHING_POINT.x}
          y1={VANISHING_POINT.y}
          x2={lane.to.x}
          y2={lane.to.y}
          stroke={palette.lane}
          strokeWidth={3}
        />
      ))}

      <Path d={PLAYFIELD_DIAMOND_PATH} fill="none" stroke={palette.edge} strokeWidth={3} />

      {LANES.map(lane => (
        <Circle
          key={`target-${lane.id}`}
          cx={lane.to.x}
          cy={lane.to.y}
          r={14}
          fill="none"
          stroke={palette.target}
          strokeWidth={3}
        />
      ))}

      {NOTE_SPECS.map(spec => {
        // The same helper functions the Skia variant's worklet mirrors,
        // computed on the JS thread.
        const u = noteProgress(elapsed, spec.phase);
        const position = notePosition(laneById(spec.laneId), u);
        return (
          <Circle
            key={spec.id}
            cx={position.x}
            cy={position.y}
            r={noteRadiusAt(u)}
            fill="none"
            stroke={palette.note}
            strokeWidth={4}
          />
        );
      })}
    </Svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Readouts                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Everything the session needs to write down, plus the numbers that make the
 * geometry checkable by eye.
 */
function Readouts({
  effectiveBackend,
  metrics,
  skia,
}: {
  effectiveBackend: RenderBackend;
  metrics: StageMetrics;
  skia: SkiaLoad;
}) {
  const frames = useFrameCounter();

  return (
    <View style={styles.readoutBlock}>
      <Row label="backend" value={effectiveBackend} accent={palette.okay} />
      <Row
        label="driver"
        value={effectiveBackend === 'skia' ? 'useClock (worklet)' : 'js-rAF (slower)'}
      />
      <Row label="skia pkg" value={skia.packageVersion} />
      <Row
        label="reanimated"
        value={
          skia.module
            ? `${String(skia.module.REANIMATED_VERSION_MAJOR ?? '?')} · worklets ${skia.module.HAS_REANIMATED_4 ? 'on' : 'off'}`
            : 'not loaded (skia absent)'
        }
      />
      {skia.module ? (
        <ClockSample module={skia.module} />
      ) : (
        <Row label="skia clock" value="— (skia absent)" />
      )}
      <Row label="frames" value={String(frames)} />
      <Divider />
      <Row
        label="stage"
        value={`${fmt(metrics.stageWidth)} × ${fmt(metrics.stageHeight)} @ ${metrics.scale.toFixed(3)}`}
      />
      <Row
        label="window"
        value={`${fmt(metrics.windowWidth)} × ${fmt(metrics.windowHeight)}`}
      />
      <Divider />
      <Row label="playfield" value={rectText(PLAYFIELD)} />
      <Row label="vanishing pt" value={pointText(VANISHING_POINT)} />
      <Row
        label="diamond ctr"
        value={`${pointText(PLAYFIELD_CENTRE)}${samePoint(PLAYFIELD_CENTRE, VANISHING_POINT) ? '  = vp ✓' : '  ≠ vp ✗'}`}
        accent={samePoint(PLAYFIELD_CENTRE, VANISHING_POINT) ? palette.okay : palette.bad}
      />
      <Row label="spawn box" value={rectText(SPAWN_BOX)} />
      <Row label="corner ul" value={pointText(PLAYFIELD_CORNERS.upperLeft)} />
      <Row label="spawn ul" value={pointText(laneById('upperLeft').from)} />
      <Row label="target ul" value={pointText(laneById('upperLeft').to)} />
      <Text style={styles.note}>
        Frames and the skia clock advance even when nothing is painted. Visible geometry is the only
        proof of a render.
      </Text>
    </View>
  );
}

/**
 * Samples Skia's `useClock` into React state at ~4 Hz so the shared value is
 * *visible* rather than merely believed.
 *
 * A separate component so `useClock` is never called conditionally: it mounts
 * only when Skia loaded. It proves the clock runs, not that Skia drew.
 */
function ClockSample({ module }: { module: SkiaModule }) {
  const clock = module.useClock();
  const [sample, setSample] = useState<number | null>(null);

  useAnimatedReaction(
    () => clock.value,
    (value, previous) => {
      if (previous === null || value - previous >= 250) {
        runOnJS(setSample)(Math.round(value));
      }
    },
    [clock],
  );

  return <Row label="skia clock" value={sample === null ? '—' : `${sample} ms`} />;
}

/**
 * A frame counter independent of both backends: a plain JS rAF loop counting
 * every tick, throttled to ~4 Hz before it reaches React state.
 *
 * Kept separate from `useClock` on purpose — `useClock` is Reanimated's
 * `useFrameCallback`, so it advances whether or not Skia paints, and deriving a
 * "frames" number from it would be a false positive.
 */
function useFrameCounter(): number {
  const [frames, setFrames] = useState(0);
  const countRef = useRef(0);

  useEffect(() => {
    let raf = 0;
    let lastReport = 0;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      countRef.current += 1;
      if (now - lastReport < 250) return;
      lastReport = now;
      setFrames(countRef.current);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return frames;
}

function Row({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, accent ? { color: accent } : null]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

function fmt(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function pointText(point: { x: number; y: number }): string {
  return `(${fmt(point.x)}, ${fmt(point.y)})`;
}

function rectText(rect: { x: number; y: number; width: number; height: number }): string {
  return `(${fmt(rect.x)}, ${fmt(rect.y)}) ${fmt(rect.width)} × ${fmt(rect.height)}`;
}

/** 1e-6 tolerance: both sides are exact percentage arithmetic, so any real
 * difference is a wireframe typo rather than float noise. */
function samePoint(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    padding: 8,
    gap: 8,
  },
  canvasColumn: {
    flex: 1,
  },
  canvasBox: {
    flex: 1,
    backgroundColor: '#05050A',
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    overflow: 'hidden',
  },
  rendererSurface: {
    position: 'absolute',
  },
  sizeBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(11, 11, 18, 0.72)',
  },
  sizeBadgeText: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 11,
    color: colors.textSecondary,
  },
  panel: {
    width: 320,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: colors.surface,
    gap: 8,
  },
  panelTitle: {
    ...typography.title,
    fontSize: 18,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  toggleButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.stageBorder,
    alignItems: 'center',
  },
  toggleButtonSelected: {
    borderColor: palette.okay,
    backgroundColor: 'rgba(94, 224, 192, 0.12)',
  },
  toggleButtonDisabled: {
    opacity: 0.35,
  },
  toggleLabel: {
    ...typography.readout,
    fontSize: 14,
    letterSpacing: 1,
    color: colors.textSecondary,
  },
  toggleLabelSelected: {
    color: palette.okay,
  },
  toggleLabelDisabled: {
    color: colors.textSecondary,
  },
  errorText: {
    ...typography.readout,
    fontSize: 11,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 4,
  },
  readoutBlock: {
    gap: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  rowLabel: {
    ...typography.label,
    width: 92,
  },
  rowValue: {
    ...typography.readout,
    fontSize: 12,
    fontFamily: fonts.mono,
    flexShrink: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.stageBorder,
    marginVertical: 3,
  },
  note: {
    ...typography.label,
    marginTop: 6,
    fontSize: 11,
    fontStyle: 'italic',
  },
});
