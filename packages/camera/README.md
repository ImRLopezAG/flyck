# @flyck/camera

A camera view for flyck with photo capture and barcode and QR scanning: `AVFoundation` and Vision
on iOS, CameraX and ZXing on Android.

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

Ask for camera access with `@flyck/permissions` first; the view never prompts. It is a separate
package so that apps without a camera screen don't ship CameraX and ZXing (see the
[Camera guide](https://flyck.dev/docs/features/camera) for its size).
