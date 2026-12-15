import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/FlyckCamera";
export * from "#nitro/FlyckCameraView";

/** Which camera: the one on the back of the device or the one facing the user. */
export type CameraFacing = "back" | "front";

/** The flash for photos. `auto` lets the camera decide from the light. */
export type CameraFlash = "off" | "on" | "auto";

/** The barcode formats both platforms read. */
export type BarcodeType =
  | "qr"
  | "aztec"
  | "datamatrix"
  | "pdf417"
  | "ean13"
  | "ean8"
  | "upc_e"
  | "code128"
  | "code39"
  | "code93"
  | "itf14"
  | "codabar";

/**
 * A barcode the camera or an image contains. The bounds are in the view's points for the live
 * camera, and in the image's pixels for `scanImage`. They are approximate: on Android they enclose
 * the points the decoder found (for a QR code, its finder patterns).
 */
export interface ScannedBarcode {
  type: BarcodeType;
  /** The decoded text. */
  data: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A photo the camera saved as a JPEG file, with an EXIF orientation that shows it upright. */
export interface CameraPhoto {
  /** A plain file path in the app's cache directory. */
  path: string;
  /** Pixels, as the photo displays. */
  width: number;
  height: number;
}

/**
 * The camera preview, photo capture and live barcode scanning: `AVCaptureSession` on iOS and
 * CameraX on Android. The session runs while `active` is true and the view is in a window.
 * It never asks for camera permission: ask with `@flyck/permissions` first. A view that starts
 * without it reports `onError("permission", …)` and starts by itself once the app returns to the
 * foreground with access granted.
 */
@iOS({ language: "swift", implementation: { className: "HybridFlyckCameraView" } })
@Android({ language: "kotlin", implementation: { className: "HybridFlyckCameraView" } })
export declare class FlyckCameraView extends View {
  public constructor();
  facing: CameraFacing;
  flash: CameraFlash;
  active: boolean;
  /** The formats to scan for; none turns scanning off. */
  barcodeTypes: BarcodeType[];

  /** Called once the preview runs, again after each restart. */
  onReady?: () => void;
  /**
   * Called when the camera can't run or a capture fails. `code` is `permission`, `unavailable`
   * (no such camera, as on the iOS Simulator) or `camera` (the system refused or lost it).
   */
  onError?: (code: string, message: string) => void;
  /** Called with the barcodes in a frame, for frames that have any. */
  onBarcodes?: (barcodes: ScannedBarcode[]) => void;

  /** Takes a photo with the current flash, as a JPEG of `quality` from 0 to 1. */
  takePhoto(quality: number): Promise<CameraPhoto>;
}

/** What the device has, and barcodes in still images. */
@iOS({ language: "swift", implementation: { className: "HybridFlyckCamera" } })
@Android({ language: "kotlin", implementation: { className: "HybridFlyckCamera" } })
export declare class FlyckCamera extends HybridObject {
  public constructor();
  /** Whether the device has a camera facing that way. */
  isAvailable(facing: CameraFacing): boolean;
  /** The barcodes of the given formats in an image file (JPEG, PNG or HEIC), read off the main thread. */
  scanImage(path: string, types: BarcodeType[]): Promise<ScannedBarcode[]>;
  scanDocument(): Promise<string[]>;
  recognizeText(path: string): Promise<string>;
}
