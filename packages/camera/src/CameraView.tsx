import { forwardRef, useImperativeHandle, useRef, type ForwardedRef } from "react";
import { NitroModules } from "nitro-core";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { checkBarcodeTypes, CameraError, toCameraError, type CameraErrorCode } from "./camera";
import type {
  BarcodeType,
  CameraFacing,
  CameraFlash,
  FlyckCameraView,
  ScannedBarcode,
} from "./specs/FlyckCamera.nitro";

/**
 * A photo saved as a JPEG in the app's cache directory, with an EXIF orientation that shows it
 * upright. The folder is emptied before the first photo of each launch: move a photo to keep it.
 */
export interface CameraPhoto {
  /** `file://` URL of the photo. */
  uri: string;
  /** Plain file path of the photo. */
  path: string;
  /** Pixels, as the photo displays (with its EXIF orientation applied). */
  width: number;
  height: number;
}

export interface CameraViewProps extends Omit<SharedViewProps, "children"> {
  /** Defaults to `back`. */
  facing?: CameraFacing;
  /** The flash for photos. Defaults to `off`. */
  flash?: CameraFlash;
  /** Runs the camera. Turn it off to stop it while the view stays on screen. Defaults to true. */
  active?: boolean;
  /** The formats `onBarcodeScanned` reports. Defaults to `["qr"]`. */
  barcodeTypes?: readonly BarcodeType[];
  /**
   * Called for each barcode that comes into view, with its bounds in the view's points. A barcode
   * that stays in view is reported once, and again only after it was out of view for
   * `scanInterval` milliseconds. Scanning runs only when this is set.
   */
  onBarcodeScanned?: (barcode: ScannedBarcode) => void;
  /** Defaults to 1000 ms. */
  scanInterval?: number;
  /** Called once the preview runs, and again after each restart. */
  onReady?: () => void;
  /**
   * Called when the camera can't run: `permission` (not granted; the view starts by itself once it
   * is and the app returns to the foreground), `unavailable` (no such camera) or `camera`.
   */
  onError?: (error: CameraError) => void;
}

/** Controls a `CameraView` from a ref. */
export interface CameraRef {
  /** Takes a photo with the current flash. `quality` is the JPEG quality, from 0 to 1, 0.9 by default. */
  takePhoto(options?: { quality?: number }): Promise<CameraPhoto>;
}

interface NativeCameraProps extends Omit<SharedViewProps, "children"> {
  facing: CameraFacing;
  flash: CameraFlash;
  active: boolean;
  barcodeTypes: BarcodeType[];
  onReady?: () => void;
  onError?: (code: string, message: string) => void;
  onBarcodes?: (barcodes: ScannedBarcode[]) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckCamera: { view: FlyckCameraView; props: NativeCameraProps };
  }
}

const FACINGS: readonly CameraFacing[] = ["back", "front"];
const FLASHES: readonly CameraFlash[] = ["off", "on", "auto"];

function createView(): FlyckCameraView {
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it.
    const Camera = NitroModules.getHybridClass("flyck_camera.FlyckCameraView") as new () => FlyckCameraView;
    return new Camera();
  } catch (cause) {
    throw new Error(
      "flyck: CameraView needs @flyck/camera's native view. Run `bunx flyck add camera`, then rebuild the app (nitro-ui ios / nitro-ui android).",
      { cause },
    );
  }
}

const NativeCamera = registerView("FlyckCamera", createView, {
  ...viewPropsSetters,
  facing: (view, value) => {
    view.facing = value ?? "back";
  },
  flash: (view, value) => {
    view.flash = value ?? "off";
  },
  active: (view, value) => {
    view.active = value ?? true;
  },
  barcodeTypes: (view, value) => {
    view.barcodeTypes = value ?? [];
  },
  onReady: (view, value) => {
    view.onReady = value;
  },
  onError: (view, value) => {
    view.onError = value;
  },
  onBarcodes: (view, value) => {
    view.onBarcodes = value;
  },
});

/**
 * Drops barcodes seen within the last `interval` milliseconds. Every sighting counts, so a barcode
 * held in view is reported once.
 */
export function createScanFilter(interval: number, now: () => number = Date.now) {
  const seen = new Map<string, number>();
  return (barcodes: readonly ScannedBarcode[]): ScannedBarcode[] => {
    const time = now();
    for (const [key, at] of seen) if (time - at >= interval) seen.delete(key);
    const fresh: ScannedBarcode[] = [];
    for (const barcode of barcodes) {
      const key = `${barcode.type}\u0000${barcode.data}`;
      if (!seen.has(key)) fresh.push(barcode);
      seen.set(key, time);
    }
    return fresh;
  };
}

function CameraViewImpl(props: CameraViewProps, ref: ForwardedRef<CameraRef>) {
  const {
    facing = "back",
    flash = "off",
    active = true,
    barcodeTypes,
    onBarcodeScanned,
    scanInterval = 1000,
    onReady,
    onError,
    ...rest
  } = props;
  if (!FACINGS.includes(facing))
    throw new RangeError(`flyck: CameraView facing must be back or front, not ${JSON.stringify(facing)}.`);
  if (!FLASHES.includes(flash))
    throw new RangeError(`flyck: CameraView flash must be off, on or auto, not ${JSON.stringify(flash)}.`);
  if (!Number.isFinite(scanInterval) || scanInterval < 0)
    throw new RangeError(`flyck: CameraView scanInterval must be 0 or more milliseconds, not ${scanInterval}.`);
  const types = onBarcodeScanned === undefined ? [] : checkBarcodeTypes(barcodeTypes ?? ["qr"]);
  const typesKey = types.join(",");
  const native = useRef<FlyckCameraView>(null);
  const latest = useRef({ onBarcodeScanned, onReady, onError });
  latest.current = { onBarcodeScanned, onReady, onError };
  const filter = useRef({ interval: scanInterval, accept: createScanFilter(scanInterval) });
  if (filter.current.interval !== scanInterval)
    filter.current = { interval: scanInterval, accept: createScanFilter(scanInterval) };
  // Kept across renders, so the native view's array and callbacks change only when their content does.
  const stableTypes = useRef({ key: typesKey, types });
  if (stableTypes.current.key !== typesKey) stableTypes.current = { key: typesKey, types };
  const callbacks = useRef({
    onReady: () => latest.current.onReady?.(),
    onError: (code: string, message: string) =>
      latest.current.onError?.(new CameraError(code as CameraErrorCode, message)),
    onBarcodes: (barcodes: ScannedBarcode[]) => {
      for (const barcode of filter.current.accept(barcodes)) latest.current.onBarcodeScanned?.(barcode);
    },
  });

  useImperativeHandle(
    ref,
    () => ({
      takePhoto: async ({ quality = 0.9 } = {}) => {
        if (!Number.isFinite(quality) || quality < 0 || quality > 1)
          throw new RangeError(`flyck: takePhoto quality must be from 0 to 1, not ${quality}.`);
        const view = native.current;
        if (view === null) throw new CameraError("camera", "The camera view isn't mounted.");
        try {
          const photo = await view.takePhoto(quality);
          return { uri: `file://${encodeURI(photo.path)}`, path: photo.path, width: photo.width, height: photo.height };
        } catch (error) {
          throw toCameraError(error);
        }
      },
    }),
    [],
  );

  return (
    <NativeCamera
      {...rest}
      ref={native}
      facing={facing}
      flash={flash}
      active={active}
      barcodeTypes={stableTypes.current.types}
      onReady={callbacks.current.onReady}
      onError={callbacks.current.onError}
      onBarcodes={types.length === 0 ? undefined : callbacks.current.onBarcodes}
    />
  );
}

/**
 * The camera preview, with photos from a ref and live barcode scanning: `AVCaptureSession` on iOS,
 * CameraX on Android. It doesn't ask for camera permission; ask with `@flyck/permissions` first.
 */
export const CameraView = forwardRef(CameraViewImpl);
