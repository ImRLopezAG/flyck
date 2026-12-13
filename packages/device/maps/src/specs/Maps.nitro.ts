import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/Maps";
export * from "#nitro/FlyckMapView";

/** The area the map shows: its center and how many degrees it spans. */
export interface NativeRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface NativeMarker {
  id: string;
  latitude: number;
  longitude: number;
  title?: string;
  subtitle?: string;
}

export type MapType = "standard" | "satellite" | "hybrid";

/**
 * A native map: MapKit's `MKMapView` on iOS and the Google Maps SDK's `MapView` on Android, which
 * needs an API key the app provides through the `@flyck/device/plugin` `maps` option. It never asks
 * for location permission: with `showsUserLocation` and no access it reports `onError("permission", …)`
 * and leaves the user's position off the map.
 */
@iOS({ language: "swift", implementation: { className: "HybridFlyckMapView" } })
@Android({ language: "kotlin", implementation: { className: "HybridFlyckMapView" } })
export declare class FlyckMapView extends View {
  public constructor();
  /** Where the map moves when this changes. */
  region: NativeRegion;
  markers: NativeMarker[];
  mapType: MapType;
  showsUserLocation: boolean;
  scrollEnabled: boolean;
  zoomEnabled: boolean;
  rotateEnabled: boolean;

  /** Called once the map can show tiles. */
  onReady?: () => void;
  /**
   * Called when the map can't run: `configuration` (no API key on Android), `unavailable` (no Google
   * Play services on Android), `permission` (`showsUserLocation` without location access) or `map`.
   */
  onError?: (code: string, message: string) => void;
  /** Called when the user stops moving the map, with the region it shows. */
  onRegionChange?: (region: NativeRegion) => void;
  onPress?: (latitude: number, longitude: number) => void;
  onMarkerPress?: (id: string) => void;

  /** Moves the map to `region`, animated over `durationMs` (0 for no animation). */
  animateTo(region: NativeRegion, durationMs: number): void;
}

/** What the platform's map provider needs before a map can show. */
@iOS({ language: "swift", implementation: { className: "HybridMaps" } })
@Android({ language: "kotlin", implementation: { className: "HybridMaps" } })
export declare class Maps extends HybridObject {
  public constructor();
  /** `apple` on iOS, `google` on Android. */
  provider(): string;
  /** Why no map can show, as `code: message`, or undefined when one can. */
  unavailableReason(): string | undefined;
}
