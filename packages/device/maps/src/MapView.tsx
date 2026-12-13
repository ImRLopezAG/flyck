import { forwardRef, useImperativeHandle, useRef, type ForwardedRef } from "react";
import { NitroModules } from "nitro-core";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { checkMapType, checkMarkers, checkRegion, markersKey, toMapError } from "./region";
import type { MapError, MapMarker, Region } from "./region";
import type { FlyckMapView, MapType, NativeMarker, NativeRegion } from "./specs/Maps.nitro";

export interface MapViewProps extends Omit<SharedViewProps, "children"> {
  /** The area the map shows. Changing it moves the map; leave it alone to let the user pan freely. */
  region: Region;
  markers?: readonly MapMarker[];
  /** Defaults to `standard`. */
  mapType?: MapType;
  /**
   * Shows the user's position. It never asks for location access: ask with `@flyck/permissions`
   * first, or the map reports `onError` with code `permission` and leaves it off. Defaults to false.
   */
  showsUserLocation?: boolean;
  /** Each defaults to true. */
  scrollEnabled?: boolean;
  zoomEnabled?: boolean;
  rotateEnabled?: boolean;
  /** Called once the map shows tiles. */
  onReady?: () => void;
  /**
   * Called when the map can't run: `configuration` (no Google Maps API key on Android), `unavailable`
   * (no Google Play services), `permission` (`showsUserLocation` without access) or `map`.
   */
  onError?: (error: MapError) => void;
  /** Called when the user stops moving the map. */
  onRegionChangeComplete?: (region: Region) => void;
  onPress?: (coordinate: { latitude: number; longitude: number }) => void;
  onMarkerPress?: (id: string) => void;
}

/** Controls a `MapView` from a ref. */
export interface MapViewRef {
  /** Moves the map to `region`, animated over `duration` milliseconds (300 by default; 0 jumps). */
  animateToRegion(region: Region, duration?: number): void;
}

interface NativeMapProps extends Omit<SharedViewProps, "children"> {
  region: NativeRegion;
  markers: NativeMarker[];
  mapType: MapType;
  showsUserLocation: boolean;
  scrollEnabled: boolean;
  zoomEnabled: boolean;
  rotateEnabled: boolean;
  onReady?: () => void;
  onError?: (code: string, message: string) => void;
  onRegionChange?: (region: NativeRegion) => void;
  onPress?: (latitude: number, longitude: number) => void;
  onMarkerPress?: (id: string) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckMap: { view: FlyckMapView; props: NativeMapProps };
  }
}

function createView(): FlyckMapView {
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it.
    const Map = NitroModules.getHybridClass("maps.FlyckMapView") as new () => FlyckMapView;
    return new Map();
  } catch (cause) {
    throw new Error(
      'flyck: MapView needs @flyck/device/maps\'s native view. List "maps" in the @flyck/device/plugin "modules" option (or use "auto"), run flyck prepare and flyck setup, and rebuild the app.',
      { cause },
    );
  }
}

const NativeMap = registerView("FlyckMap", createView, {
  ...viewPropsSetters,
  region: (view, value) => {
    if (value !== undefined) view.region = value;
  },
  markers: (view, value) => {
    view.markers = value ?? [];
  },
  mapType: (view, value) => {
    view.mapType = value ?? "standard";
  },
  showsUserLocation: (view, value) => {
    view.showsUserLocation = value ?? false;
  },
  scrollEnabled: (view, value) => {
    view.scrollEnabled = value ?? true;
  },
  zoomEnabled: (view, value) => {
    view.zoomEnabled = value ?? true;
  },
  rotateEnabled: (view, value) => {
    view.rotateEnabled = value ?? true;
  },
  onReady: (view, value) => {
    view.onReady = value;
  },
  onError: (view, value) => {
    view.onError = value;
  },
  onRegionChange: (view, value) => {
    view.onRegionChange = value;
  },
  onPress: (view, value) => {
    view.onPress = value;
  },
  onMarkerPress: (view, value) => {
    view.onMarkerPress = value;
  },
});

function MapViewImpl(props: MapViewProps, ref: ForwardedRef<MapViewRef>) {
  const {
    region,
    markers = [],
    mapType = "standard",
    showsUserLocation = false,
    scrollEnabled = true,
    zoomEnabled = true,
    rotateEnabled = true,
    onReady,
    onError,
    onRegionChangeComplete,
    onPress,
    onMarkerPress,
    ...rest
  } = props;
  const nativeRegion = checkRegion(region);
  const nativeMarkers = checkMarkers(markers);
  checkMapType(mapType);
  const native = useRef<FlyckMapView>(null);
  const latest = useRef({ onReady, onError, onRegionChangeComplete, onPress, onMarkerPress });
  latest.current = { onReady, onError, onRegionChangeComplete, onPress, onMarkerPress };
  // Kept across renders, so the native map moves or redraws markers only when their content changes.
  const stableRegion = useRef(nativeRegion);
  const r = stableRegion.current;
  if (
    r.latitude !== nativeRegion.latitude ||
    r.longitude !== nativeRegion.longitude ||
    r.latitudeDelta !== nativeRegion.latitudeDelta ||
    r.longitudeDelta !== nativeRegion.longitudeDelta
  )
    stableRegion.current = nativeRegion;
  const key = markersKey(nativeMarkers);
  const stableMarkers = useRef({ key, markers: nativeMarkers });
  if (stableMarkers.current.key !== key) stableMarkers.current = { key, markers: nativeMarkers };
  const callbacks = useRef({
    onReady: () => latest.current.onReady?.(),
    onError: (code: string, message: string) => latest.current.onError?.(toMapError(code, message)),
    onRegionChange: (next: NativeRegion) => latest.current.onRegionChangeComplete?.(next),
    onPress: (latitude: number, longitude: number) => latest.current.onPress?.({ latitude, longitude }),
    onMarkerPress: (id: string) => latest.current.onMarkerPress?.(id),
  });

  useImperativeHandle(
    ref,
    () => ({
      animateToRegion(target, duration = 300) {
        if (!Number.isFinite(duration) || duration < 0)
          throw new RangeError(`flyck: animateToRegion duration must be 0 or more milliseconds, not ${duration}.`);
        native.current?.animateTo(checkRegion(target), duration);
      },
    }),
    [],
  );

  return (
    <NativeMap
      {...rest}
      ref={native}
      region={stableRegion.current}
      markers={stableMarkers.current.markers}
      mapType={mapType}
      showsUserLocation={showsUserLocation}
      scrollEnabled={scrollEnabled}
      zoomEnabled={zoomEnabled}
      rotateEnabled={rotateEnabled}
      onReady={callbacks.current.onReady}
      onError={callbacks.current.onError}
      onRegionChange={onRegionChangeComplete === undefined ? undefined : callbacks.current.onRegionChange}
      onPress={onPress === undefined ? undefined : callbacks.current.onPress}
      onMarkerPress={onMarkerPress === undefined ? undefined : callbacks.current.onMarkerPress}
    />
  );
}

/**
 * A native map: MapKit on iOS, the Google Maps SDK on Android (with the API key from the
 * `@flyck/device/plugin` `maps` option). It never asks for location permission.
 */
export const MapView = forwardRef(MapViewImpl);
