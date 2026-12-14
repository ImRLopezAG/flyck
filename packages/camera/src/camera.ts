import { NitroModules } from "nitro-core";
import type { BarcodeType, CameraFacing, FlyckCamera, ScannedBarcode } from "./specs/FlyckCamera.nitro";

export type { BarcodeType, CameraFacing, CameraFlash, ScannedBarcode } from "./specs/FlyckCamera.nitro";

/** Every barcode format both platforms read. */
export const BARCODE_TYPES: readonly BarcodeType[] = [
  "qr",
  "aztec",
  "datamatrix",
  "pdf417",
  "ean13",
  "ean8",
  "upc_e",
  "code128",
  "code39",
  "code93",
  "itf14",
  "codabar",
];

/** Why the camera failed. */
export type CameraErrorCode = "permission" | "unavailable" | "busy" | "camera";

/** A camera failure, with a `code` to branch on. */
export class CameraError extends Error {
  readonly code: CameraErrorCode;

  constructor(code: CameraErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "CameraError";
    this.code = code;
  }
}

/** A native error as a CameraError: the native side prefixes the message with its code. */
export function toCameraError(error: unknown): CameraError {
  if (error instanceof CameraError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const code = /\b(permission|unavailable|busy|camera): /.exec(message)?.[1] as CameraErrorCode | undefined;
  const text = code === undefined ? message : message.slice(message.indexOf(`${code}: `) + code.length + 2);
  return new CameraError(code ?? "camera", text, { cause: error });
}

const MISSING =
  "flyck: the camera needs @flyck/camera's native code. Run `bunx flyck add camera`, then rebuild the app (nitro-ui ios / nitro-ui android).";

let module: FlyckCamera | undefined;

function native(): FlyckCamera {
  if (module !== undefined) return module;
  try {
    const Camera = NitroModules.getHybridClass("flyck_camera.FlyckCamera") as new () => FlyckCamera;
    module = new Camera();
    return module;
  } catch (cause) {
    throw new Error(MISSING, { cause });
  }
}

/** Throws a RangeError for formats that aren't in BARCODE_TYPES. */
export function checkBarcodeTypes(types: readonly BarcodeType[]): BarcodeType[] {
  const unknown = types.filter((type) => !BARCODE_TYPES.includes(type));
  if (unknown.length > 0)
    throw new RangeError(
      `flyck: unknown barcode type ${unknown.map((type) => JSON.stringify(type)).join(", ")}. Use ${BARCODE_TYPES.join(", ")}.`,
    );
  return [...new Set(types)];
}

/**
 * Whether the device has a camera facing that way. Check it before asking for camera permission:
 * the iOS Simulator, for one, has none.
 */
export function isCameraAvailable(facing: CameraFacing = "back"): boolean {
  return native().isAvailable(facing);
}

/**
 * The barcodes in an image file, such as a photo the user picked. Bounds are in the image's
 * pixels. Defaults to QR codes only.
 */
export async function scanImage(
  uri: string,
  options: { types?: readonly BarcodeType[] } = {},
): Promise<ScannedBarcode[]> {
  const types = checkBarcodeTypes(options.types ?? ["qr"]);
  const path = imagePath(uri, "scanImage");
  return cameraOperation(() => native().scanImage(path, types));
}

function imagePath(uri: string, operation: string): string {
  if (typeof uri !== "string" || !uri || /^file:\/\/$/i.test(uri))
    throw new TypeError(`flyck: ${operation} needs a file path or file:// URL.`);
  if (/^[a-z][a-z0-9+.-]*:/i.test(uri) && !/^file:\/\//i.test(uri))
    throw new TypeError(`flyck: ${operation} reads local files only, not ${JSON.stringify(uri)}.`);
  return /^file:\/\//i.test(uri) ? decodeURIComponent(uri.replace(/^file:\/\//i, "")) : uri;
}

let scanning = false;

/**
 * Opens the system document scanner after camera access is granted. Returns ordered local JPEG
 * paths in temporary storage, or an empty array on cancellation. A second scan rejects with
 * `busy`. Unsupported devices reject with `unavailable` and missing access with `permission`.
 */
export async function scanDocument(): Promise<string[]> {
  if (scanning) throw new CameraError("busy", "A document scan is already running.");
  scanning = true;
  try {
    return await cameraOperation(() => native().scanDocument());
  } finally {
    scanning = false;
  }
}

/**
 * Reads text on device from a local image path or file URL without camera permission.
 * Returns an empty string when no text was recognized. Android uses the Latin script model.
 */
export async function recognizeText(uri: string): Promise<string> {
  const path = imagePath(uri, "recognizeText");
  return cameraOperation(() => native().recognizeText(path));
}

async function cameraOperation<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.message === MISSING) throw error;
    throw toCameraError(error);
  }
}

/** Replaces the native module, such as with a fake in a test. Pass nothing to restore it. */
export function setCameraNative(next?: FlyckCamera) {
  module = next;
}
