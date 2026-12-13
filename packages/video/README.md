# @flyck/video

A video player view for flyck: `AVPlayer` on iOS and Media3 ExoPlayer on Android, with the system
playback controls when `controls` is on, and `play`, `pause` and `seek` from a ref.

```sh
bunx flyck add video
```

```tsx
import { Video, type VideoRef } from "@flyck/video";

const player = useRef<VideoRef>(null);

<Video ref={player} source="https://example.com/clip.mp4" controls layout={{ height: 220 }} />;
```

It is a separate package so that apps without video don't ship Media3 (see the
[Video guide](https://flyck.dev/docs/features/video) for its size).
