import { DesignStage } from '@/ui/DesignStage';
import { AudioProbe } from '@/spike/AudioProbe';

/**
 * Audio probe route — phase 1, milestone 5.
 *
 * Mirrors `app/spike/index.tsx`: a thin file whose only job is to put the probe
 * inside the 16:10 design stage and hand it the stage metrics. `expo-router`
 * picks this file up from the path; there is no other registration.
 *
 * Kept free of state and effects on purpose — a route file exports a component
 * and nothing else, because expo-router owns its other exports.
 */
export default function Audio() {
  return <DesignStage>{metrics => <AudioProbe metrics={metrics} />}</DesignStage>;
}
