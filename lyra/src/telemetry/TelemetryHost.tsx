/**
 * The telemetry host — phase 8, milestone 2.
 *
 * One component, mounted once in `app/_layout.tsx`, whose whole job is to hand the recording session
 * the two device-side pieces `src/telemetry/store.ts` cannot import itself:
 *
 * 1. the storage backend (`AsyncStorageAdapter.ts`'s `asyncStorageStore`);
 * 2. the lifecycle events (`AppState.addEventListener`), so a backgrounded app flushes the events the
 *    400 ms window still held instead of waiting for a resume that may not come.
 *
 * It also emits the app's screen views, because `usePathname()` is a router hook and this is the one
 * component that sees every route once, outside the `<Stack>` — `MenuBgmHost`'s mechanism, for
 * `MenuBgmHost`'s reason.
 *
 * It renders `null` and contains **no policy**: the key, the ring buffer, the coalescing window, the
 * read-before-write ordering, the frozen snapshot, the duplicate-view rule and the replay of a view
 * emitted before the read resolved are all `store.ts`'s and `logSession.ts`'s, which are the halves
 * `store.test.ts` and `logSession.test.ts` prove in Node. Nothing here could be tested without a
 * phone, so nothing here decides anything.
 *
 * # Why the session is a ref and not a singleton
 *
 * `SaveHost.tsx`'s answer, unchanged: the session is created by this mount and dies with this
 * unmount, and `stop()` can only ever stop the one its own effect body created. The *store* is the
 * singleton — that is what a screen imports — but the *session behind it* belongs to this mount, so
 * a remount after a fast refresh starts a recording rather than driving a stopped one.
 *
 * # Exactly two effects, and neither subscribes to the store
 *
 * The mount effect starts and stops the recording; the pathname effect logs a view. There is
 * deliberately **no `useSyncExternalStore` here**: a subscription would re-render this component once
 * per judgement event — 200+ times an Expert run — to draw nothing, and the screens that do read the
 * log subscribe themselves.
 *
 * The pathname effect is keyed on `[pathname]` alone and calls one store function, `recordScreenView`,
 * rather than building an event and calling `append`. That is not layering for its own sake: the store
 * is where a consecutive duplicate is suppressed (React 19 double-invokes development effects) and
 * where a view requested before the read resolves is replayed once after it. Both rules are asserted
 * in `store.test.ts`; neither could be asserted against a component `tsx --test` cannot load.
 *
 * # What this file does not do
 *
 * No tap instrumentation (milestone 3), no task or SEQ presentation (milestones 4–5), no export
 * (milestone 7), and no `AppState` *policy* — it supplies the subscription and `logSession.ts`
 * decides which states count as leaving (`FLUSH_APP_STATES`, imported from `save.ts` so the two
 * writers cannot disagree about it).
 *
 * The `subscribeAppState` adapter below is `SaveHost.tsx`'s, duplicated rather than imported from it:
 * exporting it from the persistence directory would make `src/persistence/` the owner of telemetry's
 * device seam, and `save.test.ts`'s "`AppState` belongs to `SaveHost.tsx` alone" is a claim scoped to
 * *that* directory — which this file is not in.
 */

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { usePathname } from 'expo-router';

import { asyncStorageStore } from '@/persistence/AsyncStorageAdapter';
import { recordScreenView, startRecording, type RecordingHandle } from '@/telemetry/store';

/**
 * `AppState`'s change event, in the shape `logSession.ts` asks for: a listener taking a plain string
 * and an unsubscribe.
 *
 * React Native's own handler also receives the *previous* status, which this does not forward — the
 * flush policy is a set membership test on the new state, so the old one is noise.
 */
function subscribeAppState(listener: (state: string) => void): () => void {
  const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
    listener(status);
  });
  return () => subscription.remove();
}

/**
 * The app's one telemetry recorder.
 *
 * `load()` is fire-and-forget from the component's point of view: it resolves in milliseconds, it
 * never rejects (a failed read is a warning and a fresh session), and there is nothing for a screen
 * to render differently while it is in flight — `snapshot()` is `null` until it lands, which is the
 * honest answer to "not read yet".
 */
export function TelemetryHost() {
  const recording = useRef<RecordingHandle | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    const created = startRecording({
      storage: asyncStorageStore,
      // The lifecycle adapter. `logSession.ts` decides *which* states flush and only installs this
      // after the read resolves; this file decides nothing about it.
      subscribeAppState,
    });
    recording.current = created;
    void created.load();

    return () => {
      // `stop()` flushes whatever the debounce still held and removes the lifecycle listener, so a
      // hot reload or an unmount cannot leave a second `AppState` listener flushing a stopped session
      // — the ordering `SaveHost.tsx` documents for the save.
      created.stop();
      recording.current = null;
    };
  }, []);

  useEffect(() => {
    // One call: the store suppresses a consecutive duplicate and replays a view that arrives before
    // the read resolves. Both are its rules, and both are tested there.
    recordScreenView(pathname);
  }, [pathname]);

  return null;
}
