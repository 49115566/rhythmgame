/**
 * The save host — phase 7, milestones 6 and 7.
 *
 * One component, mounted once in `app/_layout.tsx`, whose whole job is to call the functions
 * `src/persistence/save.ts#createSaveSession` returns and to hand the session the two device-side
 * pieces it cannot import itself:
 *
 * 1. the storage backend (`AsyncStorageAdapter.ts`'s `asyncStorageStore`);
 * 2. the lifecycle events (`AppState.addEventListener`), so a backgrounded app flushes a pending
 *    write instead of waiting out the 400 ms window.
 *
 * It renders `null` and contains **no policy**: the key, the version, the refusals, the coalescing
 * window, the read-before-write ordering and which app states count as leaving
 * (`FLUSH_APP_STATES`) are all `save.ts`'s, which is the half `save.test.ts` can prove in Node.
 * Nothing here could be tested without a phone, so nothing here decides anything.
 *
 * # What this file owns, and what it still does not
 *
 * It owns exactly two adapters — two device APIs behind the shapes `save.ts` declares — and the
 * mount/unmount lifetime. It deliberately still does not:
 *
 * - **hold the session in a module singleton.** A ref is the honest lifetime: the session is
 *   created by this mount and dies with this unmount, and `stop()` can only ever stop the one its
 *   own effect body created. A singleton would outlive a remount and need its own reset rules.
 * - **flush on unmount itself.** `stop()` does it, and did so before milestone 7.
 * - **prove the write reached disk.** The `AppState` flush *starts* the write immediately; a
 *   force-quit inside `setItem`'s own latency still loses it. That is documented rather than
 *   papered over: the phone script in `docs/device-testing.md` is what speaks to durability, and
 *   `save.test.ts` claims only "immediate, not deferred to the window".
 * - **surface a refused save.** The refusal is a `console.warn` and first launch; a screen that
 *   drew it would be guessing at an action (overwrite? retry?) nothing in this phase decided.
 *
 * # Why the AppState subscription is passed in rather than written here
 *
 * The listener is a writer, so it has to sit behind the `loaded` guard that stops a write before
 * the read resolves. Writing it here would re-implement that guard in the one file `tsx --test`
 * cannot import — the ordering bug `save.ts`'s header is about, in the one place no test could
 * catch it. So the decision lives in `save.ts` and this file only supplies
 * `AppState.addEventListener` and its `remove`.
 */

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { hydrateFrom, saveData, subscribe } from '@/state/store';

import { asyncStorageStore } from './AsyncStorageAdapter';
import { createSaveSession, type SaveSession } from './save';

/**
 * `AppState`'s change event, in the shape `save.ts` asks for: a listener taking a plain string and
 * an unsubscribe.
 *
 * React Native's own handler also receives the *previous* status, which this does not forward —
 * `save.ts`'s policy is a set membership test on the new state, so the old one is noise.
 */
function subscribeAppState(listener: (state: string) => void): () => void {
  const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
    listener(status);
  });
  return () => subscription.remove();
}

/**
 * The app's one save writer.
 *
 * The effect body runs `createSaveSession` once and `load()` once. `load()` is fire-and-forget from
 * the component's point of view: it resolves in milliseconds, it never rejects (a failed read is a
 * warning and a first launch), and there is nothing for a screen to render differently while it is
 * in flight — the Start screen draws no profile values, and the player cannot reach a coin balance
 * without the `/` → `/home` gesture.
 */
export function SaveHost() {
  const session = useRef<SaveSession | null>(null);

  useEffect(() => {
    const created = createSaveSession({
      storage: asyncStorageStore,
      // The store, structurally: `save.ts`'s `SaveStore` is `saveData`/`subscribe`/`hydrateFrom`,
      // so this module needs no new export for the host and the session stays fake-able in a test.
      store: { saveData, subscribe, hydrateFrom },
      // The lifecycle adapter. `save.ts` decides *which* states flush and only installs this after
      // the read resolves; this file decides nothing about it.
      subscribeAppState,
    });
    session.current = created;
    void created.load();

    return () => {
      // Nothing pending at a hot reload or a navigation is dropped on the floor: `stop()` flushes
      // whatever the debounce still held, and removes **both** subscriptions — the store's and the
      // lifecycle one. That is what keeps React 19's double-invoked development effect from leaving
      // a second `AppState` listener flushing a session that has already been stopped.
      created.stop();
      session.current = null;
    };
  }, []);

  return null;
}
