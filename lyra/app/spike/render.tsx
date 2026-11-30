import { DesignStage } from '@/ui/DesignStage';
import { RenderProbe } from '@/spike/RenderProbe';

/**
 * Route: the render probe.
 *
 * Thin on purpose — `DesignStage` must be the root element of a screen (see its
 * docblock), and its render prop already carries the measured stage metrics, so
 * the probe gets `scale` without measuring the window a second time.
 *
 * This file exports a component and nothing else: expo-router owns route
 * exports, and an extra named export from a route file is the classic way to
 * break the generated route manifest.
 */
export default function RenderProbeRoute() {
  return <DesignStage>{metrics => <RenderProbe metrics={metrics} />}</DesignStage>;
}
