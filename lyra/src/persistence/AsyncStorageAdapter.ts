/**
 * The AsyncStorage adapter — phase 7, milestone 6.
 *
 * **The only file in the app that imports `@react-native-async-storage/async-storage`.** That is the
 * whole reason it exists: the module reaches a native module at import time, so anything that
 * imports it cannot be loaded by `tsx --test`. Keeping the import here means `storage.ts` and
 * `save.ts` — the interface and the entire policy — stay Node-loadable, and `save.test.ts` can
 * assert the read-before-write ordering and the write coalescing without a phone.
 *
 * `save.test.ts` also asserts this is the only such file, by reading the source of every module
 * under `src/persistence/`: importing this one from a test would throw on the missing native module
 * and take the whole suite down, so the claim is checked as text.
 *
 * # Why a wrapper rather than the dependency's own type
 *
 * `AsyncStorage` has more surface than the save uses — `multiGet`, `mergeItem`, `clear()` and
 * friends. `clear()` in particular is the call that would delete a tester's purchases, and it is
 * the plausible mistake a "wipe data" chain would reach for. Handing the policy a three-method
 * interface means that call is not available to it.
 *
 * The version is pinned exactly to `2.2.0`, which is what `expo@58.1.0`'s
 * `bundledNativeModules.json` declares, and `npm run deps:check` is what refuses a range Expo Go
 * cannot load.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValueStore } from './storage';

/**
 * The device's key/value store, in the shape the save policy speaks.
 *
 * The three methods delegate straight through: no caching, no retries, no serialisation of our own —
 * coalescing is `save.ts`'s job and doing it twice would hide which layer was responsible for a
 * dropped write.
 */
export const asyncStorageStore: KeyValueStore = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
  removeItem: (key: string) => AsyncStorage.removeItem(key),
};
