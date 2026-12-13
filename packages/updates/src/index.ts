import { Application } from "nitro-ui-renderer";
import { nativeUpdates } from "./native";
import type { NativeCheckResult, NativeManifest, Updates } from "./specs/Updates.nitro";

/** A verified update manifest. */
export interface UpdateManifest {
  id: string;
  runtimeVersion: string;
  createdAt: string;
  /** The launch bundle's SHA-256, base64url. */
  launchAssetHash: string;
  launchAssetUrl: string;
  metadata?: Record<string, unknown>;
  extra?: Record<string, unknown>;
}

/** Why a check found nothing to download. */
export type NoUpdateReason =
  | "noUpdate"
  | "sameUpdate"
  | "failedBefore"
  | "runtimeMismatch"
  | "schemaMismatch"
  | "safeMode";

export type CheckResult =
  | { isAvailable: true; manifest: UpdateManifest }
  | { isAvailable: false; reason: NoUpdateReason; manifest?: UpdateManifest };

export type FetchResult =
  | { isNew: true; manifest: UpdateManifest }
  | { isNew: false; reason: NoUpdateReason; manifest?: UpdateManifest };

/** The bundle this runtime runs. */
export interface CurrentUpdate {
  /** The update's id, or undefined for the bundle embedded in the app. */
  updateId?: string;
  isEmbedded: boolean;
  createdAt?: string;
  runtimeVersion: string;
  /** The update must call `markHealthy()` or the next launch rolls it back. */
  isPendingHealthCheck: boolean;
  isSafeMode: boolean;
  /** The update this launch rolled back from. */
  rolledBackFrom?: string;
  /** A downloaded update the next launch or `reload()` runs. */
  pendingUpdateId?: string;
}

export interface UpdateRequestOptions {
  /** The manifest URL. Defaults to `configureUpdates({ url })`, then the `url` setup wrote into the app. */
  url?: string;
  /** Extra request headers, such as a channel or an auth token. */
  headers?: Record<string, string>;
}

let defaults: UpdateRequestOptions = {};

/** Sets the manifest URL and headers later calls use when they pass none. */
export function configureUpdates(options: UpdateRequestOptions): void {
  defaults = { ...defaults, ...options, headers: { ...defaults.headers, ...options.headers } };
}

function requireNative(): Updates {
  const native = nativeUpdates();
  if (native === undefined) throw new Error("@flyck/updates: the native module is missing. Run nitro-ui prepare.");
  return native;
}

function resolve(options: UpdateRequestOptions | undefined): [Updates, string, Record<string, string>] {
  const native = requireNative();
  const url = options?.url ?? defaults.url ?? native.configuredUrl;
  if (url === undefined) {
    throw new Error("@flyck/updates: no manifest URL. Set `url` in the @flyck/updates/plugin options or pass one.");
  }
  return [
    native,
    url.replaceAll("{runtimeVersion}", encodeURIComponent(native.runtimeVersion)),
    { ...defaults.headers, ...options?.headers },
  ];
}

/** Turns the native manifest into the public one, parsing `metadata` and `extra`. */
export function toManifest(native: NativeManifest): UpdateManifest {
  let parsed: { metadata?: Record<string, unknown>; extra?: Record<string, unknown> } = {};
  try {
    parsed = JSON.parse(native.metadataJson) as typeof parsed;
  } catch {}
  return {
    id: native.id,
    runtimeVersion: native.runtimeVersion,
    createdAt: native.createdAt,
    launchAssetHash: native.launchAssetHash,
    launchAssetUrl: native.launchAssetUrl,
    ...(parsed.metadata === undefined ? {} : { metadata: parsed.metadata }),
    ...(parsed.extra === undefined ? {} : { extra: parsed.extra }),
  };
}

function toCheck(result: NativeCheckResult): CheckResult {
  const manifest = result.manifest === undefined ? undefined : toManifest(result.manifest);
  if (result.isAvailable && manifest !== undefined) return { isAvailable: true, manifest };
  return {
    isAvailable: false,
    reason: (result.reason ?? "noUpdate") as NoUpdateReason,
    ...(manifest === undefined ? {} : { manifest }),
  };
}

/** Fetches the manifest and checks its signature and runtime version, without downloading. */
export async function checkForUpdate(options?: UpdateRequestOptions): Promise<CheckResult> {
  const [native, url, headers] = resolve(options);
  return toCheck(await native.check(url, headers));
}

/**
 * Downloads a newer compatible update, checks the bundle's SHA-256 against the signed manifest
 * and stages it: the next launch, or `reload()`, runs it.
 */
export async function fetchUpdate(options?: UpdateRequestOptions): Promise<FetchResult> {
  const [native, url, headers] = resolve(options);
  const result = toCheck(await native.fetch(url, headers));
  return result.isAvailable
    ? { isNew: true, manifest: result.manifest }
    : { isNew: false, reason: result.reason, ...(result.manifest === undefined ? {} : { manifest: result.manifest }) };
}

/** Restarts JavaScript on the newest verified bundle. Debug builds reload from the dev server. */
export function reload(): void {
  Application.reloadRuntime();
}

/**
 * Keeps the running update on later launches. Call it once the app has rendered and works: until
 * then, a crash or a kill rolls the update back and it is never picked again.
 */
export function markHealthy(): void {
  nativeUpdates()?.markHealthy();
}

/** The bundle this runtime runs, or the embedded one when the native module is missing. */
export function currentUpdate(): CurrentUpdate {
  const native = nativeUpdates();
  if (native === undefined)
    return { isEmbedded: true, runtimeVersion: "unknown", isPendingHealthCheck: false, isSafeMode: false };
  return native.current();
}

/** The binary's runtime version: an update must name the same one. */
export function runtimeVersion(): string | undefined {
  return nativeUpdates()?.runtimeVersion;
}

/** Removes every downloaded update; the next launch runs the embedded bundle. */
export function clearUpdates(): void {
  nativeUpdates()?.clear();
}

/** Test hooks: what a cold launch would pick, applying the same rollback a real launch does. */
export const __testing = {
  simulateLaunch: () => requireNative().simulateLaunch(),
};
