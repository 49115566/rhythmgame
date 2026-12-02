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
 * No tap instrumentation (milestone 3), no export (milestone 7), and no `AppState` *policy* — it
 * supplies the subscription and `logSession.ts` decides which states count as leaving
 * (`FLUSH_APP_STATES`, imported from `save.ts` so the two writers cannot disagree about it).
 *
 * It also does not **decide** anything about the Test Kit. Milestone 5 gave it one more job and kept
 * that job deliberately thin: when `store.ts#kitSnapshot()` says a SEQ is owed, this host pushes
 * `/seq`; which event completes which task, when the timing is written and what the answer does are
 * all `testKit.ts`'s and `store.ts`'s — the halves `testKit.test.ts` and `store.test.ts` prove in
 * Node. The host owns exactly the two things a Node test cannot: the `usePathname()` read and
 * `router.push`.
 *
 * The `subscribeAppState` adapter below is `SaveHost.tsx`'s, duplicated rather than imported from it:
 * exporting it from the persistence directory would make `src/persistence/` the owner of telemetry's
 * device seam, and `save.test.ts`'s "`AppState` belongs to `SaveHost.tsx` alone" is a claim scoped to
 * *that* directory — which this file is not in.
 */

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { router, usePathname } from 'expo-router';

import { asyncStorageStore } from '@/persistence/AsyncStorageAdapter';
import {
  kitSnapshot,
  recordScreenView,
  startRecording,
  subscribe,
  type RecordingHandle,
} from '@/telemetry/store';

/** The route the SEQ is presented on. Named once, so the two guards below cannot drift apart. */
const SEQ_PATH = '/seq';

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

  /**
   * Whether a `/seq` push is already in flight — the guard against raising two modals.
   *
   * `observe`'s `presented` mark stops a second *completion*; this stops a second *push*. They guard
   * different things and neither may be simplified away: a completion can arrive twice (a
   * re-delivered event, a development double-invoke) and the retry on the pathname change can run
   * while the first push is still settling.
   */
  const pushingRef = useRef(false);

  /**
   * The current pathname, for the subscription's listener.
   *
   * The subscription is mounted **once**, so a listener closing over `pathname` would guard against
   * the pathname the app was on when the host mounted, forever.
   */
  const pathnameRef = useRef(pathname);

  /**
   * Present the SEQ if one is owed and this screen is not already it.
   *
   * Called from two places, both needed: the store's notification (a completion happened just now)
   * and the pathname effect (a completion's push was replaced by a navigation in the same frame —
   * task 1's race, documented at that call site).
   */
  function pushSeq(here: string) {
    if (pushingRef.current) return;
    if (here === SEQ_PATH) return;
    if (kitSnapshot().seqRequested === null) return;

    pushingRef.current = true;
    router.push(SEQ_PATH);
  }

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
    pathnameRef.current = pathname;

    /*
     * The push is re-tried here, and the retry is the mitigation for this milestone's one race.
     *
     * Task 1 completes inside `app/game.tsx`'s handoff, and the very next statement in that effect
     * body is `router.replace('/results')`. A `/seq` pushed from the store's notification sits **on
     * top** of the stack, so that `replace` replaces it — the question would vanish a frame after it
     * appeared, leaving an `awaiting-seq` entry and no response. So the store leaves the request
     * pending rather than consuming it, the ref clears with the navigation, and this effect — which
     * runs once per pathname change, i.e. on `/results` one frame later — raises it again.
     */
    pushingRef.current = false;
    pushSeq(pathname);
  }, [pathname]);

  /*
   * The subscription: the store tells this host when a task completes, because `router.push` is the
   * one thing `store.ts` cannot do. The listener reads the kit's snapshot and nothing else — it
   * builds no event, writes nothing, and decides nothing about which event completed which task.
   */
  useEffect(() => {
    return subscribe(() => {
      pushSeq(pathnameRef.current);
    });
  }, []);

  return null;
}
