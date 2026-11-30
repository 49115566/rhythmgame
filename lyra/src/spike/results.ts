import { useSyncExternalStore } from 'react';

/**
 * The shared spike results store.
 *
 * Scope: phase 1's device session only. Milestone 6 owns this file in the plan;
 * it is published here because milestone 4 requires each haptics button to
 * "record its own pass/fail into the shared results store" and milestone 3 does
 * not create it. The shape below is milestone 6's planned shape
 * (`{probe, verdict: 'pass' | 'fail' | 'not-run', note}`), deliberately narrow
 * so milestone 6 extends it — adding probes to `PROBE_KEYS`, building
 * `SpikeReport` on `useProbeResults()` — rather than rewriting it.
 *
 * Deliberately not persisted: one session, one process (plan, milestone 6). A
 * module-level store also means a probe screen and the harness see the same
 * values without any provider in `app/_layout.tsx`, which is untouched here.
 *
 * `src/spike/` is disposable by design (plan, scope guard). Nothing here may be
 * imported by `src/ui/` or by any later phase.
 */

/** The probes phase 1 runs. Milestone 6 extends this union, not the shape. */
export type ProbeKey = 'render' | 'orientation' | 'haptics' | 'audio';

/** A probe's verdict. `not-run` is the honest default: nothing is green on inference. */
export type Verdict = 'pass' | 'fail' | 'not-run';

export type ProbeResult = {
  probe: ProbeKey;
  verdict: Verdict;
  /** One line, transcribed into `lyra/docs/device-testing.md` in milestone 7. */
  note: string;
};

export const PROBE_KEYS: readonly ProbeKey[] = ['render', 'orientation', 'haptics', 'audio'];

export type ProbeResults = Readonly<Record<ProbeKey, ProbeResult>>;

function initialState(): Record<ProbeKey, ProbeResult> {
  const next = {} as Record<ProbeKey, ProbeResult>;
  for (const probe of PROBE_KEYS) {
    next[probe] = { probe, verdict: 'not-run', note: 'not run' };
  }
  return next;
}

/**
 * The snapshot object is replaced, never mutated, so `useSyncExternalStore`'s
 * identity comparison is correct and an unchanged write does not notify.
 */
let state: ProbeResults = initialState();

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ProbeResults {
  return state;
}

/**
 * Record one probe's verdict. Safe to call on every render of a probe screen:
 * an identical write is a no-op, so it cannot loop through the subscribers.
 */
export function setProbeResult(probe: ProbeKey, verdict: Verdict, note = ''): void {
  const current = state[probe];
  if (current.verdict === verdict && current.note === note) return;
  state = { ...state, [probe]: { probe, verdict, note } };
  for (const listener of listeners) listener();
}

export function getProbeResult(probe: ProbeKey): ProbeResult {
  return state[probe];
}

export function getProbeResults(): ProbeResults {
  return state;
}

/** All four probes, re-rendering the caller on any change. */
export function useProbeResults(): ProbeResults {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** One probe, re-rendering the caller only when the store notifies. */
export function useProbeResult(probe: ProbeKey): ProbeResult {
  return useProbeResults()[probe];
}
