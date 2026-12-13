import { NitroModules } from "nitro-core";
import type { Maps as NativeMaps, MapType, NativeMarker, NativeRegion } from "./specs/Maps.nitro";

/** Why a map can't show or failed. */
export type MapErrorCode = "configuration" | "unavailable" | "permission" | "map";

/** A map failure, with a `code` to branch on. */
export class MapError extends Error {
  override readonly name = "MapError";
  constructor(
    readonly code: MapErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/** The area a map shows: its center and how many degrees of latitude and longitude it spans. */
export interface Region {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface MapMarker {
  /** Unique among the map's markers; `onMarkerPress` reports it. */
  id: string;
  latitude: number;
  longitude: number;
  title?: string;
  subtitle?: string;
}

export type { MapType };

const MAP_TYPES: readonly MapType[] = ["standard", "satellite", "hybrid"];

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function checkCoordinate(latitude: unknown, longitude: unknown, what: string) {
  if (!finite(latitude) || latitude < -90 || latitude > 90)
    throw new RangeError(`flyck: ${what} latitude must be from -90 to 90, not ${String(latitude)}.`);
  if (!finite(longitude) || longitude < -180 || longitude > 180)
    throw new RangeError(`flyck: ${what} longitude must be from -180 to 180, not ${String(longitude)}.`);
}

/** The region as the native map takes it, or a `RangeError` for one it can't show. */
export function checkRegion(region: Region, what = "a map region's"): NativeRegion {
  checkCoordinate(region.latitude, region.longitude, what);
  if (!finite(region.latitudeDelta) || region.latitudeDelta <= 0 || region.latitudeDelta > 180)
    throw new RangeError(`flyck: ${what} latitudeDelta must be more than 0 and at most 180.`);
  if (!finite(region.longitudeDelta) || region.longitudeDelta <= 0 || region.longitudeDelta > 360)
    throw new RangeError(`flyck: ${what} longitudeDelta must be more than 0 and at most 360.`);
  return {
    latitude: region.latitude,
    longitude: region.longitude,
    latitudeDelta: region.latitudeDelta,
    longitudeDelta: region.longitudeDelta,
  };
}

/** The markers as the native map takes them, or a `RangeError` for a bad coordinate or repeated id. */
export function checkMarkers(markers: readonly MapMarker[]): NativeMarker[] {
  const ids = new Set<string>();
  return markers.map((marker) => {
    if (typeof marker.id !== "string" || marker.id === "")
      throw new RangeError("flyck: each map marker needs a non-empty string id.");
    if (ids.has(marker.id)) throw new RangeError(`flyck: map marker id ${JSON.stringify(marker.id)} is repeated.`);
    ids.add(marker.id);
    checkCoordinate(marker.latitude, marker.longitude, `marker ${JSON.stringify(marker.id)}'s`);
    return {
      id: marker.id,
      latitude: marker.latitude,
      longitude: marker.longitude,
      ...(marker.title === undefined ? {} : { title: marker.title }),
      ...(marker.subtitle === undefined ? {} : { subtitle: marker.subtitle }),
    };
  });
}

export function checkMapType(type: MapType): MapType {
  if (!MAP_TYPES.includes(type))
    throw new RangeError(`flyck: MapView mapType must be ${MAP_TYPES.join(", ")}, not ${JSON.stringify(type)}.`);
  return type;
}

/** A key for markers' content, so the native map is updated only when they change. */
export const markersKey = (markers: readonly NativeMarker[]) =>
  JSON.stringify(markers.map((m) => [m.id, m.latitude, m.longitude, m.title ?? null, m.subtitle ?? null]));

const CODES = /^(configuration|unavailable|permission|map): /;

export function toMapError(code: string, message: string): MapError {
  const known = (["configuration", "unavailable", "permission", "map"] as const).find((each) => each === code);
  return new MapError(known ?? "map", message);
}

/** Where maps come from on this platform, and whether one can show. */
export interface MapsAvailability {
  /** `apple` (MapKit) on iOS, `google` (Google Maps SDK) on Android. */
  provider: "apple" | "google" | "none";
  available: boolean;
  /** Why not, when unavailable. */
  error: MapError | null;
}

let override: NativeMaps | undefined;
let created: NativeMaps | undefined;

/** Replaces the native maps module, such as with a fake in a test. Pass nothing to restore it. */
export function setMapsNatives(next?: { native?: NativeMaps }) {
  override = next?.native;
}

/**
 * Whether a map can show: on Android it needs the API key `flyck setup` writes from the
 * `@flyck/device/plugin` `maps` option, and Google Play services. Check it before showing a
 * `MapView` to offer a fallback (such as an address list) instead.
 */
export function getMapsAvailability(): MapsAvailability {
  let module: NativeMaps;
  try {
    module =
      override ?? created ?? (created = new (NitroModules.getHybridClass("maps.Maps") as new () => NativeMaps)());
  } catch (cause) {
    return {
      provider: "none",
      available: false,
      error: new MapError(
        "configuration",
        'flyck: maps need @flyck/device/maps\'s native module. List "maps" in the @flyck/device/plugin "modules" option (or use "auto"), run flyck prepare and flyck setup, and rebuild the app.',
        { cause },
      ),
    };
  }
  const provider = module.provider() === "google" ? "google" : "apple";
  const reason = module.unavailableReason();
  if (reason === undefined) return { provider, available: true, error: null };
  const match = CODES.exec(reason);
  const error = match === null ? new MapError("map", reason) : toMapError(match[1]!, reason.slice(match[0].length));
  return { provider, available: false, error };
}
