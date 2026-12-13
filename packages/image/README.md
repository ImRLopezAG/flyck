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

The memory cache is bounded by entries and by the estimated bytes of each decoded image at the size
of the largest view that showed it (`Image.setMemoryCacheLimit({ entries, bytes })`, 100 and 96 MiB
by default). It never evicts an image a view shows. When a flyck `List` is mounted, the cache follows
the List's shared frame scheduler: moderate pressure halves the byte limit, critical pressure keeps
only shown images, prefetches run at most 4 at a time (2, then 1, under pressure) and placeholder
hashes decode in frame slices. BlurHash targets cap the longest side at 64 px normally,
32 px under moderate pressure and 16 px under critical pressure.

It is a separate package so that apps without remote images don't ship its native code. See the
[Images guide](https://flyck.dev/docs/features/image).
