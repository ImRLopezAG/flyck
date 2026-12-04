import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/NetworkMonitor";

/** The kind of connection the device uses for traffic now; `none` while there is none. */
export type NetworkType = "wifi" | "cellular" | "ethernet" | "other" | "none";

/** What the operating system reports about the default network. */
export interface NetworkInfo {
  /** Whether the default network can reach the internet, as far as the system knows. */
  isConnected: boolean;
  type: NetworkType;
  /** Whether the connection is metered or constrained, as on cellular or a hotspot. */
  isExpensive: boolean;
}

/** Stops a network listener. */
export interface NetworkSubscription {
  remove: () => void;
}

/**
 * Network state from `NWPathMonitor` on iOS and `ConnectivityManager`'s default network callback
 * on Android. It starts monitoring when first created and keeps going for the app's lifetime.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridNetworkMonitor" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridNetworkMonitor" },
})
export declare class NetworkMonitor extends HybridObject {
  public constructor();
  /** The latest state; connected over an unmetered `other` link until the system reports one. */
  getState(): NetworkInfo;
  /** Receives each change of the default network's state. */
  addListener(listener: (info: NetworkInfo) => void): NetworkSubscription;
}
