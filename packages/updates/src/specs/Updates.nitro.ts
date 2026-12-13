import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Updates";

/** An update's manifest, as the native side read and verified it. */
export interface NativeManifest {
  id: string;
  runtimeVersion: string;
  createdAt: string;
  /** The launch asset's SHA-256, base64url as the Expo Updates protocol writes it. */
  launchAssetHash: string;
  launchAssetUrl: string;
  /** The manifest's `metadata` and `extra` objects, as JSON. */
  metadataJson: string;
}

/** What a check found. */
export interface NativeCheckResult {
  /** A compatible, verified update that differs from the running one and was never rolled back. */
  isAvailable: boolean;
  /** Why no update is available: `noUpdate`, `sameUpdate`, `failedBefore` or `runtimeMismatch`. */
  reason?: string;
  manifest?: NativeManifest;
}

/** The bundle this runtime runs. */
export interface NativeCurrentUpdate {
  /** The update's id, or undefined for the embedded bundle. */
  updateId?: string;
  isEmbedded: boolean;
  createdAt?: string;
  runtimeVersion: string;
  /** Whether the update still has to call `markHealthy` before later launches keep it. */
  isPendingHealthCheck: boolean;
  isSafeMode: boolean;
  /** The update this launch rolled back from, when the last one crashed before it was healthy. */
  rolledBackFrom?: string;
  /** A downloaded update the next launch or reload runs. */
  pendingUpdateId?: string;
}

/** What the next launch or reload picks, without changing anything but the stored state it would. */
export interface NativeLaunchChoice {
  updateId?: string;
  path?: string;
  rolledBackFrom?: string;
}

/**
 * Over-the-air updates. The native side owns everything a compromised bundle must not decide:
 * fetching the manifest, checking its ed25519 signature and the runtime version, hashing the
 * download, and picking which bundle the app launches.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridUpdates" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridUpdates" },
})
export declare class Updates extends HybridObject {
  public constructor();
  /** The binary's runtime version: Info.plist `FlyckUpdatesRuntimeVersion` / manifest meta-data, else the app version. */
  readonly runtimeVersion: string;
  /** The manifest URL setup wrote into the native project, if any. */
  readonly configuredUrl: string | undefined;
  /** Whether a public key is configured, so every update must be signed. */
  readonly requiresSignature: boolean;
  current(): NativeCurrentUpdate;
  /** Fetches and verifies the manifest at `url`. */
  check(url: string, headers: Record<string, string>): Promise<NativeCheckResult>;
  /** Checks, then downloads and hashes the launch asset and stages it for the next launch or reload. */
  fetch(url: string, headers: Record<string, string>): Promise<NativeCheckResult>;
  /** Keeps the running update on later launches. Until then a crash rolls it back. */
  markHealthy(): void;
  /** Removes every downloaded update; the next launch runs the embedded bundle. */
  clear(): void;
  /** Runs the launch-time choice now, as the next launch would: for tests. */
  simulateLaunch(): NativeLaunchChoice;
}
