# @flyck/camera

## 0.0.1-alpha.1

### Patch Changes

- 5bddbba: A new package, `@flyck/camera`, adds a `CameraView` with photo capture and barcode and QR scanning: `AVFoundation` and Vision on iOS, CameraX and ZXing on Android, without Google Play Services. It takes `facing`, `flash` and `active`; `onBarcodeScanned` reads the formats in `barcodeTypes` from the preview, reporting each code once while it stays in view; and a ref's `takePhoto({ quality })` saves a JPEG that displays upright. `scanImage(uri)` reads barcodes from an image file, and `isCameraAvailable()` says whether the device has a camera. The view never prompts: ask for access with `@flyck/permissions`, and a view waiting for it starts once it is granted. Add it with `bunx flyck add camera`; apps without it ship none of its native code.
- 022edf2: Add system document scanning and on-device text recognition, opt-in background playback with system media controls, and picture-in-picture lifecycle improvements. Reject blank Bluetooth and NFC usage descriptions during preparation.
