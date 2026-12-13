import { NitroModules } from "nitro-core";
import { isAllowed, permissions } from "@flyck/permissions";
import type { Location as NativeLocation, LocationAccuracy, NativePosition } from "./specs/Location.nitro";

export type { LocationAccuracy } from "./specs/Location.nitro";

/** Why a position could not be read. */
export type LocationErrorCode = "permission-denied" | "unavailable" | "timeout";

/** A failed location request, with a `code` to branch on. */
export class LocationError extends Error {
  override readonly name = "LocationError";
  constructor(
    readonly code: LocationErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/** A position fix. Values the fix does not have are null. */
export interface Position {
  coords: {
    latitude: number;
    longitude: number;
    /** Metres; above sea level on iOS, above the WGS84 ellipsoid on Android. */
    altitude: number | null;
    /** Horizontal accuracy radius in metres. */
    accuracy: number;
    altitudeAccuracy: number | null;
    /** Degrees from true north while moving. */
    heading: number | null;
    /** Metres per second. */
    speed: number | null;
  };
  /** When the fix was taken, in milliseconds since the epoch. */
  timestamp: number;
  /** True when the user allowed only approximate location: the fix is deliberately blurred. */
  approximate: boolean;
}

export interface CurrentPositionOptions {
  /** How precise the fix should be. Defaults to `balanced`. Higher accuracy is slower and uses more power. */
  accuracy?: LocationAccuracy;
  /** Accept the last known fix when it is at most this many milliseconds old. Defaults to 0: always a fresh one. */
  maximumAge?: number;
  /** Give up after this many milliseconds with code `timeout`. Defaults to 15 000. */
  timeout?: number;
  /** Ask for location permission through `@flyck/permissions` when it was not answered yet. Defaults to true. */
  requestPermission?: boolean;
}

export interface WatchPositionOptions {
  /** Defaults to `balanced`. */
  accuracy?: LocationAccuracy;
  /** Metres the device must move between updates. Defaults to 0. */
  distanceInterval?: number;
  /** Milliseconds between updates at the least. Defaults to 0. */
  timeInterval?: number;
  /** Defaults to true, as for `getCurrentPosition`. */
  requestPermission?: boolean;
  /** Called when the watch fails, such as when location is turned off or permission is refused. */
  onError?: (error: LocationError) => void;
}

/** Stops a `watchPosition`. */
export interface LocationSubscription {
  remove(): void;
}

const ACCURACIES: readonly LocationAccuracy[] = ["lowest", "low", "balanced", "high", "best"];
const CODES = /\b(permission-denied|unavailable|timeout): /;

let override: NativeLocation | undefined;
let created: NativeLocation | undefined;
let permissionSource: (request: boolean) => Promise<"granted" | "limited" | "denied"> = defaultPermission;

function native(): NativeLocation {
  if (override !== undefined) return override;
  if (created !== undefined) return created;
  try {
    const Hybrid = NitroModules.getHybridClass("location.Location") as new () => NativeLocation;
    created = new Hybrid();
    return created;
  } catch (cause) {
    throw new Error(
      'flyck: location needs @flyck/device/location\'s native module. List "location" in the @flyck/device/plugin "modules" option (or use "auto"), run flyck prepare and rebuild the app.',
      { cause },
    );
  }
}

async function defaultPermission(request: boolean) {
  const status = request ? await permissions.request("location") : await permissions.check("location");
  if (!isAllowed(status)) return "denied";
  return status === "limited" ? "limited" : "granted";
}

/**
 * Replaces the native module and the permission check, such as with fakes in a test. Pass nothing
 * to restore them.
 */
export function setLocationNatives(next?: {
  native?: NativeLocation;
  permission?: (request: boolean) => Promise<"granted" | "limited" | "denied">;
}) {
  override = next?.native;
  permissionSource = next?.permission ?? defaultPermission;
}

function toError(error: unknown): LocationError {
  if (error instanceof LocationError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const match = CODES.exec(message);
  if (match === null) return new LocationError("unavailable", message, { cause: error });
  return new LocationError(match[1] as LocationErrorCode, message.slice(match.index + match[0].length), {
    cause: error,
  });
}

function checkAccuracy(accuracy: LocationAccuracy) {
  if (!ACCURACIES.includes(accuracy))
    throw new RangeError(
      `flyck: location accuracy must be one of ${ACCURACIES.join(", ")}, not ${JSON.stringify(accuracy)}.`,
    );
}

function toPosition(fix: NativePosition, approximate: boolean): Position {
  return {
    coords: {
      latitude: fix.latitude,
      longitude: fix.longitude,
      altitude: fix.altitude ?? null,
      accuracy: fix.accuracy,
      altitudeAccuracy: fix.altitudeAccuracy ?? null,
      heading: fix.heading ?? null,
      speed: fix.speed ?? null,
    },
    timestamp: fix.timestamp,
    approximate,
  };
}

/** Checks, and asks for when allowed, location permission. Resolves to whether only approximate location is allowed. */
async function permit(request: boolean): Promise<boolean> {
  const status = await permissionSource(request);
  if (status === "denied") throw new LocationError("permission-denied", "Location access is not allowed.");
  return status === "limited";
}

/**
 * The device's position. Asks for location permission through `@flyck/permissions` first unless
 * `requestPermission` is false. Rejects with a `LocationError`: `permission-denied`, `unavailable`
 * (location services off, or no fix to be had) or `timeout`.
 */
export async function getCurrentPosition(options: CurrentPositionOptions = {}): Promise<Position> {
  const { accuracy = "balanced", maximumAge = 0, timeout = 15_000, requestPermission = true } = options;
  checkAccuracy(accuracy);
  if (!(timeout > 0)) throw new RangeError(`flyck: getCurrentPosition needs a positive timeout, not ${timeout}.`);
  const approximate = await permit(requestPermission);
  const module = native();
  if (maximumAge > 0) {
    const last = module.lastKnown();
    if (last !== undefined && Date.now() - last.timestamp <= maximumAge) return toPosition(last, approximate);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new LocationError("timeout", `No position within ${timeout} ms.`)),
      // A little after the native timeout, which stops the request; this one only guarantees the rejection.
      timeout + 250,
    );
  });
  try {
    const fix = await Promise.race([module.getCurrent(accuracy, timeout), timedOut]);
    return toPosition(fix, approximate);
  } catch (error) {
    throw toError(error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls `callback` with each new position until `remove()` is called. Asks for permission first,
 * as `getCurrentPosition` does; a refusal reaches `onError` and stops the watch.
 */
export function watchPosition(
  callback: (position: Position) => void,
  options: WatchPositionOptions = {},
): LocationSubscription {
  const { accuracy = "balanced", distanceInterval = 0, timeInterval = 0, requestPermission = true, onError } = options;
  checkAccuracy(accuracy);
  let removed = false;
  let id: number | undefined;
  const fail = (error: unknown) => {
    if (!removed) onError?.(toError(error));
  };
  void permit(requestPermission)
    .then((approximate) => {
      if (removed) return;
      id = native().watch(
        { accuracy, distanceInterval, timeIntervalMs: timeInterval },
        (fix) => {
          if (!removed) callback(toPosition(fix, approximate));
        },
        (message) => fail(new Error(message)),
      );
    })
    // Also catches a missing native module or a watch that fails to start.
    .catch(fail);
  return {
    remove() {
      if (removed) return;
      removed = true;
      if (id !== undefined) native().clearWatch(id);
    },
  };
}
