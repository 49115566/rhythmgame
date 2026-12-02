/**
 * The telemetry host and the recorder's device boundary — phase 8, milestone 2.
 *
 * `TelemetryHost.tsx` cannot be imported by a Node test: it imports `react-native` and `expo-router`,
 * and — worse — `@/persistence/AsyncStorageAdapter`, whose native module throws under `tsx --test`
 * and would take the whole suite down at **load**. So the proof is the established headless idiom
 * (`menuScreens.test.ts`, `save.test.ts`, `settingsScreen.test.ts`): read the files, strip the
 * comments, assert about the code that is actually there.
 *
 * # What this file covers, and what it deliberately does not
 *
 * This is **not** a rendering test. Whether the recorder writes to the right key on a phone, whether
 * a screen view reaches disk on a cold launch, whether the freeze survives Hermes — those are
 * milestone 8's device script. What it covers is the class of claim that is otherwise eyeballed once
 * and then rots silently:
 *
 * 1. **The hosts are ordered and unique.** `<MenuBgmHost />`, `<SaveHost />`, `<TelemetryHost />`,
 *    then `<Stack>` — so `menuScreens.test.ts`'s `audioAt < stackAt` and `save.test.ts`'s
 *    `audioAt < saveAt < stackAt` keep passing, and the recorder is a sibling of the stack rather
 *    than a child of a route that unmounts.
 * 2. **The host holds no policy.** It calls `startRecording` once, logs `recordScreenView(pathname)`
 *    once, passes `asyncStorageStore` and an `AppState` adapter, calls `stop()` — and contains none
 *    of `createLogSession`, `appendEvent` or `serializeRecord`, which are `store.ts`'s and
 *    `logSession.ts`'s. A host that built its own event would be the one file no test could check.
 * 3. **The device boundary is one file deep.** No top-level route imports the native storage module,
 *    the adapter, the write policy or `expo-file-system`; and every non-test `.ts` under
 *    `src/telemetry/` is device-free **except `shareExport.ts`, named in one place below** — no React,
 *    no React Native, no Skia, no `expo-` package and no asset registry (whose `require()` of a `.png`
 *    would fail under `tsx --test`).
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** match count, and the stripped sources a minimum length, before
 * the real assertion — `menuScreens.test.ts`'s discipline. A regex broken by a reformat would
 * otherwise pass vacuously over an empty match, which is the failure mode a source scan is most
 * prone to.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

const LAYOUT_URL = new URL('../../app/_layout.tsx', import.meta.url);
const HOST_URL = new URL('../telemetry/TelemetryHost.tsx', import.meta.url);
const APP_DIRECTORY = fileURLToPath(new URL('../../app/', import.meta.url));
const TELEMETRY_DIRECTORY = fileURLToPath(new URL('../telemetry/', import.meta.url));

function readText(url: URL): string {
  return readFileSync(fileURLToPath(url), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. `_layout.tsx`'s telemetry comment *discusses* `<Stack>` and the host order, and the
 * host's header names `createLogSession`, `appendEvent` and `asyncStorageStore` while explaining
 * what it does not do — so a raw-text scan would find the very strings it is asserting the absence
 * of, in the explanation of why they are absent. `save.test.ts` strips for the same reason.
 */
function liveCodeOf(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

/**
 * Every module specifier a source imports, in the three forms this repository uses:
 * `import … from 'x'`, a side-effect `import 'x'`, and a CommonJS `require('x')`.
 *
 * **Specifiers, not raw text** — `save.test.ts` makes the same distinction for the same reason: the
 * prose in a header names the packages it keeps out, and a text scan would forbid explaining the
 * boundary it is checking.
 */
function importedSpecifiers(source: string): readonly string[] {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/(?:from|require\()\s*'([^']+)'/g)) {
    specifiers.push(match[1]);
  }
  for (const match of source.matchAll(/^\s*import\s+'([^']+)'/gm)) {
    specifiers.push(match[1]);
  }
  return specifiers;
}

/**
 * Whether a specifier reaches a device, in the family this directory may never import.
 *
 * Written as a positive test over the *families* rather than a list of the five packages in use, so a
 * future file that adds `expo-sqlite` or `react-native-fs` fails here rather than at a device pass.
 * `assets/registry` is the app-specific member of the family: it `require()`s a `.png` at import
 * time, which throws under `tsx --test`.
 */
function isDeviceSpecifier(specifier: string): boolean {
  if (specifier === 'react' || specifier === 'react-dom') return true;
  if (specifier.startsWith('react-native') || specifier.startsWith('@react-native')) return true;
  if (specifier.startsWith('@shopify/react-native-skia')) return true;
  if (specifier === 'expo' || specifier.startsWith('expo-') || specifier.startsWith('expo/')) return true;
  if (/assets\/registry/.test(specifier)) return true;
  return false;
}

const LAYOUT = liveCodeOf(readText(LAYOUT_URL));
const HOST = liveCodeOf(readText(HOST_URL));

/* -------------------------------------------------------------------------- */
/* 1. The layout mounts the host once, in the pinned order                    */
/* -------------------------------------------------------------------------- */

describe('the host is mounted once, in the layout, after the other two hosts', () => {
  test('the stripped sources are substantial, so the scans below mean something', () => {
    // A broken stripper would leave these empty and every assertion below would pass vacuously.
    assert.ok(LAYOUT.length > 500, `app/_layout.tsx stripped to ${LAYOUT.length} chars — stripper broken?`);
    assert.ok(HOST.length > 300, `TelemetryHost.tsx stripped to ${HOST.length} chars — stripper broken?`);
  });

  test('the layout imports TelemetryHost from the telemetry directory', () => {
    assert.ok(
      /import \{ TelemetryHost \} from '@\/telemetry\/TelemetryHost'/.test(LAYOUT),
      'the layout does not import TelemetryHost from @/telemetry/TelemetryHost',
    );
    const imports = LAYOUT.match(/import \{ TelemetryHost \}/g) ?? [];
    assert.equal(imports.length, 1, `TelemetryHost is imported ${imports.length} time(s)`);
  });

  test('exactly one <TelemetryHost /> is mounted', () => {
    // One recorder. A second would be a second session racing one storage key — and
    // `startRecording` stops the previous one, so the survivor would be whichever mounted last.
    const mounts = LAYOUT.match(/<TelemetryHost \/>/g) ?? [];
    assert.equal(mounts.length, 1, `TelemetryHost is mounted ${mounts.length} time(s); it must be exactly once`);
  });

  test('audio < save < telemetry < stack, so both pre-existing assertions survive', () => {
    // Not cosmetic. `menuScreens.test.ts` asserts `<MenuBgmHost />` precedes `<Stack `, and
    // `save.test.ts` asserts `audioAt < saveAt < stackAt`; a third host inserted in the wrong place
    // breaks one of them, and a host *inside* `<Stack>` would unmount with its route — which is the
    // whole reason all three sit outside it.
    const audioAt = LAYOUT.indexOf('<MenuBgmHost />');
    const saveAt = LAYOUT.indexOf('<SaveHost />');
    const telemetryAt = LAYOUT.indexOf('<TelemetryHost />');
    const stackAt = LAYOUT.indexOf('<Stack ');

    assert.ok(
      audioAt !== -1 && saveAt !== -1 && telemetryAt !== -1 && stackAt !== -1,
      'a host or the stack is missing from the layout',
    );
    assert.ok(audioAt < saveAt, 'SaveHost is mounted before MenuBgmHost');
    assert.ok(saveAt < telemetryAt, 'TelemetryHost is mounted before SaveHost');
    assert.ok(telemetryAt < stackAt, 'TelemetryHost is inside or after the Stack, so it would not outlive a route');
  });

  test('the layout declares exactly the five screens this phase has', () => {
    // Phase 8's survey screens are milestones 4–6's, and each is a decision of its own: `/seq` is a
    // `transparentModal` (decision 7) and joined the four screens that existed before this phase in
    // milestone 5. **This assertion is milestone 2's and milestone 5 makes it change** — it is not a
    // tidy-up, and the milestone's commit message says so.
    //
    // Asserting the **names** rather than a count is the stronger claim: a count of five would still
    // pass if someone swapped `/shop-item` for `/seq`.
    const names = [...LAYOUT.matchAll(/<Stack\.Screen\s+name="([^"]+)"/g)].map(match => match[1]);
    assert.ok(names.length >= 5, `the layout declares only ${names.length} named screens; the scan is looking at the wrong text`);
    assert.deepEqual(
      names.slice().sort(),
      ['game', 'index', 'pause', 'seq', 'shop-item'],
      `the layout declares ${JSON.stringify(names)}; milestone 5 adds /seq and nothing else`,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The host holds no policy                                                */
/* -------------------------------------------------------------------------- */

describe('the host only dispatches into the store', () => {
  test('it creates the session through startRecording, once', () => {
    const starts = HOST.match(/startRecording\(/g) ?? [];
    assert.equal(starts.length, 1, `the host calls startRecording ${starts.length} time(s); it must be once`);
    assert.ok(/void created\.load\(\)/.test(HOST), 'the host does not start the read');
  });

  test('it logs exactly one screen view per pathname, through the store', () => {
    // The store's `recordScreenView` is where the duplicate and pre-read rules live, so the host must
    // call it rather than building a `screenView` event of its own — the calls are counts, not shapes.
    const views = HOST.match(/recordScreenView\(/g) ?? [];
    assert.equal(views.length, 1, `the host calls recordScreenView ${views.length} time(s); it must be once`);
    assert.ok(/recordScreenView\(pathname\)/.test(HOST), 'the view is not logged with the router’s pathname');
    assert.ok(/usePathname\(\)/.test(HOST), 'the host does not read the router’s pathname');
    assert.ok(
      /\}, \[pathname\]\)/.test(HOST),
      'the pathname effect is not keyed on [pathname] alone, so it would run on unrelated renders',
    );
    assert.ok(
      !/append\(/.test(HOST),
      'the host appends an event it built itself rather than going through the store',
    );
  });

  test('it stops the session in its cleanup', () => {
    // `stop()` flushes what the 400 ms window still held — an unmount without it drops the tail of
    // the session, and leaves an AppState listener flushing a session that no longer exists.
    assert.ok(/created\.stop\(\)/.test(HOST), 'the cleanup does not stop the session');
    const stops = HOST.match(/created\.stop\(\)/g) ?? [];
    assert.equal(stops.length, 1, `the session is stopped ${stops.length} time(s); it must be once`);
  });

  test('it holds the session in a ref and renders null', () => {
    // A ref is the honest lifetime (`SaveHost.tsx`'s reasoning): the session dies with the mount and
    // `stop()` can only reach the one its own effect body created.
    assert.ok(/useRef</.test(HOST), 'the session is not held in a ref');
    assert.ok(/return null;/.test(HOST), 'the host draws something; it must render null');
  });

  test('it hands the session the device’s storage and the AppState adapter', () => {
    // The two things `store.ts` cannot import. The `KeyValueStore` shape is `storage.ts`'s, so the
    // host passes the one adapter rather than speaking to the native module.
    assert.ok(/storage: asyncStorageStore/.test(HOST), 'the host does not pass asyncStorageStore');
    assert.ok(
      /import \{ asyncStorageStore \} from '@\/persistence\/AsyncStorageAdapter'/.test(HOST),
      'the storage adapter is not imported from @/persistence/AsyncStorageAdapter',
    );
    // The policy of *which* states flush is `logSession.ts`'s (`FLUSH_APP_STATES`, imported from
    // `save.ts`); the host supplies the subscription and decides nothing about it.
    assert.ok(/AppState\.addEventListener\('change'/.test(HOST), 'the host does not subscribe to AppState changes');
    assert.ok(/subscribeAppState/.test(HOST), 'the host does not hand the lifecycle source to the session');
  });

  test('no policy leaked into the host', () => {
    // The budget, the key, the serialisation and the ordering rule are all Node-testable modules. A
    // host that re-implemented any of them would be the one place no test could look — `save.test.ts`
    // makes the same claim about `SaveHost.tsx`, in prose and in a scan.
    for (const forbidden of ['createLogSession', 'appendEvent', 'serializeRecord', 'parseRecord', 'LOG_KEY']) {
      assert.ok(!HOST.includes(forbidden), `the host names ${forbidden}; that decision belongs to the store`);
    }
    assert.ok(
      !/from '\.\/(logSession|record)'/.test(HOST),
      'the host imports the write policy or the document directly rather than going through the store',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The device boundary is one file deep                                    */
/* -------------------------------------------------------------------------- */

describe('no route and no policy module reaches a device', () => {
  test('no top-level app/ file imports a storage, policy or file-system module', () => {
    // Top-level only: `app/dev/` and `app/spike/` are the documented device harnesses, and the claim
    // here is about the routes the player reaches. The four forbidden names are the ones a route
    // would reach for while "just" logging an event or exporting a file.
    const entries = readdirSync(APP_DIRECTORY, { withFileTypes: true })
      .filter(entry => entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')))
      .map(entry => entry.name);
    assert.ok(entries.length >= 10, `only ${entries.length} route files found; the scan is looking at the wrong place`);

    const forbidden = [
      { name: 'the native storage module', pattern: /@react-native-async-storage/ },
      { name: 'the storage adapter', pattern: /@\/persistence\/AsyncStorageAdapter|\.\.\/src\/persistence\/AsyncStorageAdapter/ },
      { name: 'the telemetry write policy', pattern: /@\/telemetry\/logSession|\.\.\/src\/telemetry\/logSession/ },
      { name: 'expo-file-system', pattern: /expo-file-system/ },
    ];

    for (const file of entries) {
      const source = readText(new URL(`../../app/${file}`, import.meta.url));
      const specifiers = importedSpecifiers(liveCodeOf(source));
      for (const { name, pattern } of forbidden) {
        const offenders = specifiers.filter(specifier => pattern.test(specifier));
        assert.deepEqual(offenders, [], `app/${file} imports ${name}: ${offenders.join(', ')}`);
      }
    }
  });

  test('every non-test .ts in src/telemetry/ is device-free except the named share half', () => {
    // Enumerated with `readdirSync`, so the rule is **total**: a fourth module added to this directory
    // is covered the day it lands, rather than being caught only if someone remembers to add it to a
    // list. `logSession.test.ts` keeps its own narrower two-name check; this is the directory-wide
    // claim that check's header leaves open.
    //
    // **One named exception**, phase 8 milestone 7: `shareExport.ts` is the export's device half and
    // imports `expo-file-system` and `expo-sharing`, which is how it earns its place beside the pure
    // builder — the same one-file-deep split `AsyncStorageAdapter.ts` gives `src/persistence/`, and the
    // shape `save.test.ts` encodes with its `AsyncStorageAdapter.ts` carve-out. It is a single name in
    // a single place, and the non-vacuity assertion at the foot of this test proves the exemption is
    // *needed* rather than lingering after a refactor moved the imports elsewhere.
    const DEVICE_EXCEPTIONS = ['shareExport.ts'] as const;
    const entries = readdirSync(TELEMETRY_DIRECTORY, { withFileTypes: true });

    // No subdirectories: one would escape the flat scan silently, and this directory is flat by design
    // (`record.ts`, `logSession.ts`, `store.ts`, `shareExport.ts` and the host).
    const directories = entries.filter(entry => entry.isDirectory()).map(entry => entry.name);
    assert.deepEqual(directories, [], `src/telemetry/ gained subdirectories, which this scan does not reach`);

    const files = entries.filter(entry => entry.isFile()).map(entry => entry.name);
    const modules = files.filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'));
    const hosts = files.filter(name => name.endsWith('.tsx'));

    // The guard: three Node-loadable modules and exactly one device component. A smaller count would
    // mean the scan is reading the wrong directory, and the loop below would pass over nothing.
    assert.ok(modules.length >= 3, `only ${modules.length} non-test .ts modules found in src/telemetry/`);
    for (const expected of ['record.ts', 'logSession.ts', 'store.ts']) {
      assert.ok(modules.includes(expected), `${expected} is missing from src/telemetry/`);
    }
    assert.deepEqual(hosts, ['TelemetryHost.tsx'], `the directory holds unexpected components: ${hosts.join(', ')}`);

    // The exception must name a file that is actually there — an exemption for a module that no longer
    // exists would make the loop below *look* like it covers six files while covering five.
    for (const exception of DEVICE_EXCEPTIONS) {
      assert.ok(modules.includes(exception), `${exception} is exempted from this scan but is not in src/telemetry/`);
    }

    for (const file of modules) {
      const specifiers = importedSpecifiers(readText(new URL(`../../src/telemetry/${file}`, import.meta.url)));
      // At least one import, so a file the reader failed to parse cannot pass by having no specifiers
      // at all — the vacuous case the minimum counts elsewhere in this file exist to prevent.
      assert.ok(specifiers.length >= 1, `${file} parsed to zero imports; the import scan is broken`);
      if ((DEVICE_EXCEPTIONS as readonly string[]).includes(file)) continue;
      const offenders = specifiers.filter(isDeviceSpecifier);
      assert.deepEqual(offenders, [], `${file} imports a device module: ${offenders.join(', ')}`);
    }

    // And the exception is the exception, not the rule: it **does** import the two device modules it
    // exists for. Without this half a refactor could move both imports into the pure builder — taking
    // the suite down at load — and the exemption left behind would silently cover a device-free file.
    // `TelemetryHost.tsx` gets the same treatment just below.
    const shareSpecifiers = importedSpecifiers(
      readText(new URL('../../src/telemetry/shareExport.ts', import.meta.url)),
    );
    for (const expected of ['expo-file-system', 'expo-sharing']) {
      assert.ok(
        shareSpecifiers.includes(expected),
        `shareExport.ts does not import ${expected}; its exemption from the scan above is no longer justified`,
      );
    }

    // The pure half stays pure, and the scan above would catch it anyway: this names the file so a
    // reader of the failure sees which half of the split broke.
    const payloadSpecifiers = importedSpecifiers(
      readText(new URL('../../src/telemetry/exportPayload.ts', import.meta.url)),
    );
    assert.ok(
      payloadSpecifiers.includes('@/spike/deviceFacts'),
      'exportPayload.ts does not name deviceFacts, so the `import type` rung may have been dropped',
    );
    const payloadOffenders = payloadSpecifiers.filter(isDeviceSpecifier);
    assert.deepEqual(
      payloadOffenders,
      [],
      `exportPayload.ts imports a device module: ${payloadOffenders.join(', ')} — the builder must stay pure`,
    );

    // And the host is the exception, not the rule: it does import a device module, which is what
    // makes the exclusion above a decision rather than an accident.
    const hostSpecifiers = importedSpecifiers(readText(HOST_URL));
    assert.ok(hostSpecifiers.length >= 3, `TelemetryHost.tsx parsed to ${hostSpecifiers.length} imports; scan broken?`);
    assert.ok(
      hostSpecifiers.some(specifier => specifier === 'react-native'),
      'TelemetryHost.tsx does not import react-native; the exclusion above is no longer justified',
    );
  });

  test('the directory names itself the fourth device-import exception, once', () => {
    // `AsyncStorageAdapter.ts` is the app's one import of the native module, and `save.test.ts`
    // asserts that inside `src/persistence/`. This is the other half: whatever the telemetry host
    // imports, it must not import the native module directly — it goes through the adapter.
    const hostSpecifiers = importedSpecifiers(readText(HOST_URL));
    const native = hostSpecifiers.filter(specifier => specifier.includes('@react-native-async-storage'));
    assert.deepEqual(native, [], `TelemetryHost.tsx imports the native storage module directly: ${native.join(', ')}`);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The store is the seam every later milestone imports                     */
/* -------------------------------------------------------------------------- */

describe('the store exports what milestones 3–7 will call', () => {
  const STORE = liveCodeOf(readText(new URL('../telemetry/store.ts', import.meta.url)));

  test('the public surface is exported, and the snapshot is the stable-by-identity pair', () => {
    assert.ok(STORE.length > 2_000, `store.ts stripped to ${STORE.length} chars — stripper broken?`);
    for (const name of [
      'subscribe',
      'snapshot',
      'append',
      'recordScreenView',
      'recordSurvey',
      'recordRun',
      'stamp',
      'currentScreen',
      'startRecording',
      'reset',
    ]) {
      assert.ok(
        new RegExp(`export function ${name}\\b`).test(STORE),
        `store.ts does not export ${name}, which a later milestone names`,
      );
    }
  });

  test('it reads no clock of its own outside the injected pair', () => {
    // The rule `logSession.test.ts` pins for the policy, one level up: the two clocks enter through
    // `startRecording` and are read through `stamp`. A bare `Date.now()` elsewhere would be a
    // timestamp no test could inject, and a second place the two clocks could disagree.
    const bare = STORE.match(/\bDate\.now\(\)|\bperformance\.now\(\)/g) ?? [];
    // Two: the two defaults in `startRecording`. Both are *references*, not calls, but counting the
    // text is the honest form — a third occurrence means a second read seam has appeared.
    assert.ok(bare.length >= 1, 'store.ts never mentions a clock; the scan is looking at the wrong text');
    assert.equal(bare.length, 2, `store.ts reads a clock in ${bare.length} places; the seam is startRecording alone`);
  });

  test('the clock reference is installed by startRecording, not read at module load', () => {
    // `Date.now`/`performance.now` must be assigned inside `startRecording`, so a test's injected
    // clocks replace the defaults rather than racing them.
    assert.ok(/readWallClock = options\.now \?\? Date\.now/.test(STORE), 'the wall clock is not installed from the options');
    assert.ok(
      /readMonotonicClock = options\.monotonicNow \?\? \(\(\) => performance\.now\(\)\)/.test(STORE),
      'the monotonic clock is not installed from the options',
    );
  });
});
