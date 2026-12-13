---
title: Vision barcode detection fails or misbehaves on the iOS Simulator, and the Android emulator can't show a code to the camera
date: 2026-12-12
category: integration-issues
module: "@flyck/camera (HybridFlyckCamera.swift scanImage) and the chat-bench camera harness"
problem_type: integration_issue
component: camera
severity: medium
applies_when:
  - "A VNDetectBarcodesRequest throws 'Could not create inference context' (com.apple.Vision Code=9) on the Simulator"
  - "Vision returns no barcodes, duplicate barcodes, or formats you didn't ask for on the Simulator"
  - "You want a device test to point the Android emulator's camera at a barcode"
tags: [ios, simulator, vision, barcode, android-emulator, camera, harness]
---

# Vision barcodes on the iOS Simulator

## What happens

`scanImage` in `@flyck/camera` reads still images with Vision's `VNDetectBarcodesRequest`. On an
iOS 27 Simulator, the default (newest) request revision throws:

```
Error Domain=com.apple.Vision Code=9 "Could not create inference context"
```

The newer revisions run an ML model that needs the Neural Engine or the GPU, and the Simulator has
neither.

Pinning the request's compute device to the CPU (`setComputeDevice(.cpu…, for: .main)`) stops the
error, but the request then finds nothing in an image that clearly holds a QR code.

## What works

On the Simulator only, use revision 1, which needs no model:

```swift
let request = VNDetectBarcodesRequest()
#if targetEnvironment(simulator)
  request.revision = VNDetectBarcodesRequestRevision1
#endif
// Set after the revision: setting the revision resets them.
request.symbologies = types.flatMap(symbologies)
```

Revision 1 has two more traps:

- **Setting `revision` resets `symbologies`.** Set the symbologies first and the request scans every
  format, so a QR-only scan returns an EAN-13. Set them after the revision, and filter the results by
  the requested types anyway.
- **One 1D barcode comes back many times,** about once per scan line, all with the same payload.
  Merge observations with the same type and payload, using the union of their bounding boxes.

Real devices keep the default revision. The Simulator is still worth testing on, because the rest
of the path is shared: reading the file and its EXIF orientation, mapping symbologies, and flipping
Vision's bottom-left origin into image pixels.

## The Android emulator can't show a barcode to the camera

The emulator's emulated camera shows a fixed pixel-art scene. Starting it with
`-camera-back virtualscene -virtualscene-poster wall=qr.png` did not put the poster in view on
emulator builds for Android 17: the log says `Using default virtual scene mode for the environment`,
and the camera still shows the built-in scene.

So the live-scanning path (ZXing on CameraX analysis frames) can only be checked for "runs without
errors and reports nothing" on the emulator. Decoding and image-bounds mapping are covered through
`scanImage` with fixture images, which the harness server `scripts/camera-fixtures.ts` copies into
the app's cache before launch:

- On the Simulator, it copies straight into `simctl get_app_container … data`.
- On Android, it pushes to `/data/local/tmp` and copies in with `run-as`.

## Camera permission in the Android harness

`pm revoke` stops a running app, so camera access is revoked by the harness server before launch,
and the server grants it on request. Granting doesn't stop the app. To make a view waiting for
access restart the way it would after the real prompt, the server then sends the app home
(`input keyevent KEYCODE_HOME`) and back (`monkey -p <pkg> -c android.intent.category.LAUNCHER 1`),
which fires `ON_RESUME`.
