import * as Device from 'expo-device';
import Constants from 'expo-constants';

/**
 * The environment facts the report block carries, read once.
 *
 * Milestone 6's report needs the device model, the iOS version, the project's
 * SDK and an Expo Go note, and the harness shows the same values live. Both read
 * them through this one function so the on-screen readout and the copied block
 * cannot disagree, and so exactly one file knows the field names of
 * `expo-device` and `expo-constants`.
 *
 * Field names verified against the installed packages rather than guessed
 * (`expo-device@58.0.5`, `expo-constants@58.0.16`):
 *
 * - `Device.modelName` / `modelId` / `osVersion` / `osBuildId` are `string | null`.
 * - `Constants.expoConfig?.sdkVersion` — there is **no** top-level
 *   `Constants.sdkVersion` on this pin, so the config object is the only source.
 * - `Constants.expoVersion` is "the version string of the Expo Go app currently
 *   running" and is `null` outside Expo Go; `Constants.executionEnvironment` is
 *   `'storeClient'` in Expo Go (and in a dev client).
 *
 * Nothing here subscribes or re-renders: these values do not change while the
 * app is running, so a caller reads once at mount.
 */

export type DeviceFacts = {
  /** iOS: "iPhone XS Max". `null` on an unreadable platform. */
  modelName: string | null;
  /** iOS: "iPhone11,2". The hardware identifier, useful in a bug report. */
  modelId: string | null;
  /** iOS: "18.1". */
  osVersion: string | null;
  /** iOS: "22B83". */
  osBuildId: string | null;
  /** The project's SDK version from the running manifest. `null` outside a dev server. */
  sdkVersion: string | null;
  /** Expo Go's own version, `null` outside Expo Go. */
  expoVersion: string | null;
  /** `executionEnvironment`, stringified: `storeClient` in Expo Go. */
  executionEnvironment: string;
  /** `false` in a simulator. Recorded because a simulator verdict is not a device verdict. */
  isDevice: boolean;
};

export function readDeviceFacts(): DeviceFacts {
  return {
    modelName: Device.modelName,
    modelId: Device.modelId,
    osVersion: Device.osVersion,
    osBuildId: Device.osBuildId,
    sdkVersion: Constants.expoConfig?.sdkVersion ?? null,
    expoVersion: Constants.expoVersion,
    executionEnvironment: String(Constants.executionEnvironment),
    isDevice: Device.isDevice,
  };
}

/** `null`/empty → `unknown`, so the report never prints a bare `null`. */
export function orUnknown(value: string | null | undefined): string {
  return value === null || value === undefined || value === '' ? 'unknown' : value;
}
