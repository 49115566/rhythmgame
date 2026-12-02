/**
 * The storage seam — phase 7, milestone 6.
 *
 * One interface, three promises, and a live in-memory implementation. **This file imports
 * nothing that touches a device**: no `@react-native-async-storage/async-storage`, no
 * `react-native`, no `expo-*`. That is the whole reason the file exists, because every policy in
 * `save.ts` — the debounce, the ordering rule, the refusal handling — is tested in Node against
 * `createMemoryStore()`, and a test that imports the device adapter would fail to *load* rather
 * than fail an assertion (`src/state/settings.ts`'s header records the same trap for Skia).
 *
 * The split mirrors the audio directory's, deliberately: `save.ts` beside this file is the
 * policy, `AsyncStorageAdapter.ts` is the one import of the native module, and `SaveHost.tsx` is
 * the one React component. Only those last two are un-loadable from `tsx --test`.
 *
 * # Why the interface is shape-typed rather than AsyncStorage's own type
 *
 * `AsyncStorage` also has `multiGet`, `mergeItem`, `getAllKeys` and `clear`. None of them is used,
 * and an interface that offered them would invite a policy that depends on one — `clear()` in
 * particular is the call that would delete a tester's purchases. `KeyValueStore` is the three
 * methods the save needs, so a fake for a test is three functions and a replacement backend is
 * three functions.
 */

/* -------------------------------------------------------------------------- */
/* The interface                                                              */
/* -------------------------------------------------------------------------- */

/**
 * A string-keyed, promise-returning key/value store.
 *
 * `getItem` resolves `null` for a key that was never written — the same "absent is not empty"
 * convention `AsyncStorage` uses, and the one `parseSave`'s caller needs to tell first launch from
 * a corrupt save. `setItem` and `removeItem` resolve when the write has been made.
 */
export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/* -------------------------------------------------------------------------- */
/* The in-memory store                                                        */
/* -------------------------------------------------------------------------- */

/**
 * A `KeyValueStore` backed by a `Map` — the whole backend a test needs.
 *
 * Beyond the three interface methods it exposes three readers that only make sense for an
 * in-memory double, and each is what makes one claim of this milestone checkable rather than
 * observable:
 *
 * - `writeCount()` — how many `setItem` calls landed. "Zero writes before the first read" and
 *   "ten schedules, one write" are both counts, not shapes;
 * - `peek(key)` — the stored string, synchronously, so a test can assert *which* payload the
 *   debounce kept;
 * - `keys()` — what is stored, so a test can say "nothing else was written" and so milestone 7's
 *   clear-cache assertion ("never removes `SAVE_KEY`") has something to look at.
 *
 * `initial` seeds it: a test that wants the app to launch *with* a save writes the JSON in and
 * hands the store to the session.
 */
export type MemoryStore = KeyValueStore & {
  /** The string under `key`, or `null`. Synchronous — a test's read, not the app's. */
  peek(key: string): string | null;
  /** Every key currently stored, in insertion order. */
  keys(): readonly string[];
  /** How many `setItem` calls have landed. The coalescing and ordering assertions count this. */
  writeCount(): number;
};

/**
 * A live in-memory store.
 *
 * Deliberately *not* frozen and deliberately not a singleton: each call is an independent
 * backend, so one test cannot see another's writes, and `createSaveSession` can be handed a fresh
 * one per test with no reset step.
 *
 * The values are kept as the exact strings `setItem` was given — no parsing, no normalisation —
 * because the point of a storage double is to be a byte box. A double that tidied its input could
 * make `parseSave`'s round trip pass for a reason the device would not reproduce.
 */
export function createMemoryStore(initial: Readonly<Record<string, string>> = {}): MemoryStore {
  const entries = new Map<string, string>(Object.entries(initial));
  let writes = 0;

  return {
    getItem: (key: string) => Promise.resolve(entries.get(key) ?? null),
    setItem: (key: string, value: string) => {
      entries.set(key, value);
      writes += 1;
      return Promise.resolve();
    },
    removeItem: (key: string) => {
      entries.delete(key);
      return Promise.resolve();
    },
    peek: (key: string) => entries.get(key) ?? null,
    keys: () => Array.from(entries.keys()),
    writeCount: () => writes,
  };
}
