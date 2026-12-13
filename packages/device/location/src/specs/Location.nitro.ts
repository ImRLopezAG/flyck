import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Location";

/**
 * How precise a position should be, from cheapest to most precise. `lowest` is about city level,
 * `low` about a kilometre, `balanced` about a hundred metres, `high` about ten metres and `best`
 * the most the device can do.
 */
export type LocationAccuracy = "lowest" | "low" | "balanced" | "high" | "best";

/** A position as the system reports it. Optional fields are left out when the fix has no value for them. */
export interface NativePosition {
  latitude: number;
  longitude: number;
  /** Metres above sea level on iOS, above the WGS84 ellipsoid on Android. */
  altitude?: number;
  /** Horizontal accuracy radius in metres. */
  accuracy: number;
  altitudeAccuracy?: number;
  /** Degrees from true north, 0 to 360, while moving. */
  heading?: number;
  /** Metres per second. */
  speed?: number;
  /** When the fix was taken, in milliseconds since the epoch. */
  timestamp: number;
}

export interface NativeWatchOptions {
  accuracy: LocationAccuracy;
  /** Metres the device must move before the next update; 0 for every update. */
  distanceInterval: number;
  /** Milliseconds between updates at the least; 0 for as often as the system reports. */
  timeIntervalMs: number;
}

/**
 * The device location: `CLLocationManager` on iOS and the framework `LocationManager` on Android
 * (no Google Play Services). It never asks for permission; `@flyck/permissions` does. Errors start
 * with a code: `permission-denied:`, `unavailable:` or `timeout:`.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridLocation" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridLocation" },
})
export declare class Location extends HybridObject {
  public constructor();
  /** The last position the system has, possibly old, or undefined when it has none. */
  lastKnown(): NativePosition | undefined;
  /** A fresh position; rejects with `timeout:` after `timeoutMs`. */
  getCurrent(accuracy: LocationAccuracy, timeoutMs: number): Promise<NativePosition>;
  /** Starts delivering positions; returns an id for `clearWatch`. Errors arrive through `onError`. */
  watch(
    options: NativeWatchOptions,
    onPosition: (position: NativePosition) => void,
    onError: (message: string) => void,
  ): number;
  /** Stops a watch. Unknown ids are ignored. */
  clearWatch(id: number): void;
}
