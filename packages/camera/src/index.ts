/**
 * A camera view with photo capture and barcode and QR scanning.
 *
 * ```tsx
 * import { CameraView, isCameraAvailable, type CameraRef } from "@flyck/camera";
 *
 * const camera = useRef<CameraRef>(null);
 * <CameraView ref={camera} layout={{ flex: 1 }} onBarcodeScanned={(code) => open(code.data)} />;
 * const photo = await camera.current?.takePhoto();
 * ```
 */
export { CameraView, createScanFilter } from "./CameraView";
export type { CameraPhoto, CameraRef, CameraViewProps } from "./CameraView";
export { BARCODE_TYPES, CameraError, isCameraAvailable, recognizeText, scanDocument, scanImage } from "./camera";
export type { BarcodeType, CameraErrorCode, CameraFacing, CameraFlash, ScannedBarcode } from "./camera";
