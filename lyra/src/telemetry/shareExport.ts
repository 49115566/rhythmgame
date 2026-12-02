/**
 * The export's device half — phase 8, milestone 7.
 *
 * One file, two imports of a native module, and one gesture's worth of work: build the document with
 * `exportPayload.ts#buildExport`, serialise it **once**, write it into the cache directory, and hand it
 * to the iOS share sheet. This is the only file in the app that imports `expo-file-system` or
 * `expo-sharing`, which is the same one-file-deep boundary `AsyncStorageAdapter.ts` gives
 * `src/persistence/`: the policy and the shape are Node-testable (`exportPayload.ts`, `store.ts`,
 * `record.ts`), and exactly one unprovable module sits in front of the device.
 *
 * `telemetryScreens.test.ts` scans `src/telemetry/` for device imports and carries `shareExport.ts` as
 * its **one named exception**, with a non-vacuity assertion that the two imports above are really here —
 * so this file cannot quietly become device-free and leave a stale exemption behind.
 *
 * # Every failure is a return, not a throw
 *
 * `Sharing.isAvailableAsync()` resolves `false` on some simulators and in some build configurations, and
 * a write can fail for a reason the app cannot fix (no space, a cache directory the OS revoked). Neither
 * is a crash: `app/settings.tsx` already documents the `Clipboard.setStringAsync`-returns-a-boolean
 * discipline, and this module is the same shape one level up — `ShareExportResult` is a discriminated
 * union whose failure arm carries a **reason** the caller renders as words. There is no `throw` in this
 * file, and the two `try`/`catch` blocks exist to convert the two device calls' throws into reasons.
 *
 * The three reasons are deliberately distinct rather than one `'failed'`:
 *
 * - `'unavailable'` — the platform will not present a sheet at all (simulator). Nothing the tester did.
 * - `'write-failed'` — the document never reached the disk, so there is nothing to share.
 * - `'share-failed'` — the file exists and the sheet refused or errored; the file is on the phone.
 *
 * That third state is worth naming because it is recoverable by a retry, whereas the second is not, and a
 * researcher reading a toast can tell which happened.
 *
 * # `write` is awaited, and that is load-bearing on this pin
 *
 * `expo-file-system@58.0.15`'s `File#write` returns `Promise<void>` (verified in
 * `node_modules/expo-file-system/build/internal/NativeFileSystem.types.d.ts`, not assumed). Sharing
 * `file.uri` without awaiting it races a half-written file, and the researcher gets a truncated JSON —
 * the exact failure `ExportDocument.counts` exists to make *visible* but cannot prevent. The plan's
 * sketch omits the `await`; this file has it.
 *
 * # No `export` event here
 *
 * This module holds no store and appends nothing. The `export` event is `app/settings.tsx`'s, because that
 * screen already holds the one `stamp()` and the write imports — see `store.ts`'s header on why the clock
 * read belongs to the emitting seam. So nothing in this file can disagree with the log about when the
 * file was written: the caller passes `exportedAtMs` in, and stamps its event from the same reading.
 *
 * # What only a phone can prove
 *
 * That `File#write` on this pin creates a file `Sharing.shareAsync` can hand to the iOS sheet, that the
 * sheet appears over the app, and that the file then AirDrops or mails off the device. That is §11 of
 * `docs/device-testing.md`, milestone 8's script. Everything this module *decides* — the filename, the
 * serialisation, the reason vocabulary, the await — is either here to read or asserted in
 * `exportPayload.test.ts`.
 */

import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { readDeviceFacts } from '@/spike/deviceFacts';

import {
  buildExport,
  exportFileName,
  type AppFacts,
  type ExportDocument,
} from './exportPayload';
import type { TelemetryRecord } from './record';

/* -------------------------------------------------------------------------- */
/* The result                                                                 */
/* -------------------------------------------------------------------------- */

/** Why an export did not produce a shared file, in the three shapes that are actually different. */
export type ShareExportFailure =
  /** The platform has no share sheet (a simulator, most commonly). Nothing was shared. */
  | 'unavailable'
  /** The document never reached the disk, so there was nothing to share. */
  | 'write-failed'
  /** The file exists on the phone, but the sheet refused or errored. A retry can succeed. */
  | 'share-failed';

/**
 * What `shareSessionExport` answers.
 *
 * The success arm carries what the toast prints — the filename, the character count and the event count
 * — so the screen does not have to re-derive any of them, and so the log's `export` event can be built
 * from this one object rather than from a second serialisation.
 */
export type ShareExportResult =
  | {
      readonly ok: true;
      /** The name `exportFileName` produced, which is what is on the phone. */
      readonly fileName: string;
      /** `JSON.stringify(document).length` — characters, which is what a `length` counts. */
      readonly characters: number;
      /** The document's own event count: `counts.events`. */
      readonly itemCount: number;
    }
  | { readonly ok: false; readonly reason: ShareExportFailure };

/* -------------------------------------------------------------------------- */
/* The app block                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The running manifest's identifying fields, as `AppFacts`.
 *
 * `deviceFacts.ts` is deliberately **not** edited: its header claims to be the one reader of *device*
 * field names, and these are a different set (a build's name and version, not a handset's). It reads
 * `Constants.expoConfig` for `sdkVersion` too, and that duplication is the honest cost of not growing a
 * phase-4 module into a milestone-7 concern — both read the same field, neither owns the other's shape.
 *
 * Every field defaults to `null` rather than to a placeholder string: `Constants.expoConfig` is absent in
 * a bare bundle, and `null` is what "this build does not say" looks like in JSON. A caller that wants a
 * word (`deviceFacts.ts#orUnknown`) decides that at the point of display, not here.
 */
export function readAppFacts(): AppFacts {
  const config = Constants.expoConfig;
  return {
    name: config?.name ?? null,
    version: config?.version ?? null,
    sdkVersion: config?.sdkVersion ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* The export                                                                 */
/* -------------------------------------------------------------------------- */

/** What `shareSessionExport` needs. */
export type ShareSessionExportOptions = {
  /** The record to export. Read only — the builder copies it and writes nothing back. */
  readonly record: TelemetryRecord;
  /** Wall-clock ms of the export: the same reading the caller stamps its `export` event with. */
  readonly exportedAtMs: number;
};

/**
 * Write one JSON file and open the share sheet for it.
 *
 * The order matters and is the whole function: facts, document, **one** serialisation, write, availability
 * check, share. The serialisation happens once because `characters` must describe the bytes that were
 * actually written — serialising again for the toast would be a second document that could differ.
 *
 * `Sharing.isAvailableAsync()` is checked **after** the write rather than before it, which is a choice:
 * checking first would skip the write on a simulator, and the write is the part that can be tested by
 * eye in the Files app even when the sheet cannot appear. The cost is a cache file on a simulator, which
 * the OS reclaims.
 */
export async function shareSessionExport({
  record,
  exportedAtMs,
}: ShareSessionExportOptions): Promise<ShareExportResult> {
  const document: ExportDocument = buildExport({
    record,
    facts: readDeviceFacts(),
    appFacts: readAppFacts(),
    exportedAtMs,
  });

  // One serialisation: this string is both what lands on disk and what `characters` counts.
  const json = JSON.stringify(document);

  const fileName = exportFileName({ sessionId: record.sessionId, exportedAtMs });
  const file = new File(Paths.cache, fileName);

  try {
    // Awaited: `write` returns a Promise on this pin, and sharing before it settles races a partial file.
    await file.write(json);
  } catch {
    return { ok: false, reason: 'write-failed' };
  }

  if (!(await Sharing.isAvailableAsync())) {
    return { ok: false, reason: 'unavailable' };
  }

  try {
    await Sharing.shareAsync(file.uri, {
      // The extension already says JSON; the MIME type is what Android's intent and iOS's UTI lookup use.
      mimeType: 'application/json',
      dialogTitle: 'Lyra session',
    });
  } catch {
    return { ok: false, reason: 'share-failed' };
  }

  return {
    ok: true,
    fileName,
    characters: json.length,
    itemCount: document.counts.events,
  };
}
