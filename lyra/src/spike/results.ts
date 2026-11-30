import { useSyncExternalStore } from 'react';

/**
 * The shared spike results store.
 *
 * Scope: phase 1's device session only. Milestone 4 published it because the
 * haptics probe must "record its own pass/fail into the shared results store";
 * milestone 6 extends it with the labels the harness rows and the copied report
 * share, and does not change the shape. The record is
 * `{probe, verdict: 'pass' | 'fail' | 'not-run', note}`.
 *
 * Deliberately not persisted: one session, one process (plan, milestone 6). A
 * module-level store also means a probe screen and the harness see the same
 * values without any provider in `app/_layout.tsx`, which is untouched here.
 * The corollary is that a Metro reload clears every verdict — the session's
 * durable artifact is the copied report block, not this store.
 *
 * `src/spike/` is disposable by design (plan, scope guard). Nothing here may be
 * imported by `src/ui/` or by any later phase.
 */

/** The probes phase 1 runs, in the order the session walks them. */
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

/**
 * The display name of each probe, shared by the harness rows and the copied
 * report so a renamed probe cannot drift between the two. Milestone 6 owns this
 * so the names live beside the keys rather than in a screen.
 */
export const PROBE_LABELS: Readonly<Record<ProbeKey, string>> = {
  render: 'Render',
  orientation: 'Orientation',
  haptics: 'Haptics',
  audio: 'Audio',
};

export type ProbeResults = Readonly<Record<ProbeKey, ProbeResult>>;

function initialState(): Record<ProbeKey, ProbeResult> {
  const next = {} as Record<ProbeKey, ProbeResult>;
  for (const probe of PROBE_KEYS) {
    // An empty note, not `'not run'`: the verdict already says nothing has
    // happened, and the note is a person's sentence. Pre-filling it would put a
    // pseudo-observation in the report block and in the text input that
    // milestone 7 transcribes.
    next[probe] = { probe, verdict: 'not-run', note: '' };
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
 *
 * Last writer wins, deliberately. A probe screen re-publishing its own computed
 * note therefore replaces a note typed in `SpikeReport` — the harness says so on
 * screen rather than the store pretending to merge two authors' sentences.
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
