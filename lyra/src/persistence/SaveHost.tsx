/**
 * The save host — phase 7, milestone 6.
 *
 * One component, mounted once in `app/_layout.tsx`, whose whole job is to call the three functions
 * `src/persistence/save.ts#createSaveSession` returns:
 *
 * 1. `load()` on mount — read the stored payload once, migrate it, hydrate the store, and **then**
 *    subscribe to it (that ordering is the session's, not this file's);
 * 2. `flush()` on unmount — write anything the debounce is still holding;
 * 3. `stop()` — unsubscribe.
 *
 * It renders `null` and contains **no policy**: the key, the version, the refusals, the 400 ms
 * coalescing window and the ordering guarantee are all `save.ts`'s, which is the half
 * `save.test.ts` can prove in Node. Nothing here could be tested without a phone, so nothing here
 * decides anything.
 *
 * # What this file deliberately does not do, yet
 *
 * Phase 7's last milestone (7) adds an `AppState` listener, so a force-quit inside the 400 ms window
 * still lands and a corrupt save is not overwritten until the player changes something. Adding it
 * here would put milestone 7's proof in milestone 6's commit, and the plan keeps them apart because
 * the two are verified differently — this milestone by `npm test`, that one by a documented restart
 * on the phone.
 *
 * # Why the session is a ref rather than a module singleton
 *
 * `MenuBgmHost`'s player is a singleton because it must outlive navigation and a gesture on another
 * screen creates it. A save session is created by its own mount and dies with its own unmount, so a
 * ref is the honest lifetime — and it keeps `stop()` idempotent under React 19's double-invoked
 * effects in development, because the cleanup can only ever stop the session its own effect body
 * created.
 */

import { useEffect, useRef } from 'react';

import { hydrateFrom, saveData, subscribe } from '@/state/store';

import { asyncStorageStore } from './AsyncStorageAdapter';
import { createSaveSession, type SaveSession } from './save';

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
    });
    session.current = created;
    void created.load();

    return () => {
      // Nothing pending at a hot reload or a navigation is dropped on the floor: `stop()` flushes
      // whatever the debounce still held before it unsubscribes.
      created.stop();
      session.current = null;
    };
  }, []);

  return null;
}
