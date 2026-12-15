# @flyck/image

An image component for flyck with a disk and memory cache, BlurHash and ThumbHash placeholders,
prefetch and `contentFit`. It builds on Nitro UI's `Image` view, which decodes at the view's size
off the main thread, and adds a small native module that downloads images into the app's cache
directory.

```sh
bunx flyck add image
```

```tsx
import { Image } from "@flyck/image";

<Image
  source="https://example.com/photo.jpg"
  placeholder={{ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" }}
  contentFit="cover"
  layout={{ width: 200, height: 200 }}
/>;
```

Rebuild the native app after upgrading. Flyck uses physical memory on iOS and the app heap on
Android to set a default cache budget of 8–96 MiB and up to 100 entries. Override either limit
with `Image.setMemoryCacheLimit({ entries, bytes })`. Mounted images stay resident.

Downloads, probes and reads share one, two or four slots. Nitro UI schedules bitmap decoding at
the measured view size. The shared frame scheduler halves the byte budget and caps work at two
slots under moderate pressure. Critical pressure drops idle images and admits one job at a time.

It is a separate package so that apps without remote images don't ship its native code. See the
[Images guide](https://flyck.dev/docs/features/image).
