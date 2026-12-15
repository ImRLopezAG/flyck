# @flyck/camera

A camera view for flyck with photo capture and barcode and QR scanning: `AVFoundation` and Vision
on iOS, CameraX and ZXing on Android. It also supports document capture and on-device OCR.

```sh
bunx flyck add camera
```

```tsx
import { CameraView, scanImage, type CameraRef } from "@flyck/camera";

const camera = useRef<CameraRef>(null);

<CameraView ref={camera} layout={{ flex: 1 }} onBarcodeScanned={(code) => open(code.data)} />;
const photo = await camera.current?.takePhoto({ quality: 0.8 });
const codes = await scanImage(photo.uri);
```

Ask for camera access with `@flyck/permissions` first; the view never prompts. The same permission is required for `scanDocument()`, which returns temporary JPEG paths in page
order or `[]` on cancellation. Android document capture requires Google Play services. Call
`recognizeText(path)` on a page or any local image without camera access. It returns text or an
empty string using Vision on iOS and bundled Latin OCR on Android.
See the [Camera guide](https://flyck.dev/docs/features/camera) for setup and error handling.
