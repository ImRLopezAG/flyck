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

## Picture in Picture

Rebuild the native app after upgrading to pick up the new video bindings.
Opt in per player with `pictureInPicture`. The package adds no permissions or background
modes. On iOS enable Background Modes → Audio, AirPlay, and Picture in Picture in the app
target. Play an unmuted clip with the playback audio session. With `controls`, use the
system PiP button on iOS. For a custom button use the layer player as shown below.

On Android 8+ set `android:supportsPictureInPicture="true"` on the playback activity.
Merge `screenSize|smallestScreenSize|screenLayout|orientation` into its
`android:configChanges` to preserve playback through resizing. Android shrinks the whole
activity, so use a dedicated player screen and hide surrounding chrome in PiP.

```tsx
import { useRef } from "react";
import { Video, type VideoRef } from "@flyck/video";
import { Button, VStack } from "@flyck/ui";

export function PiPProbe({ uri }: { uri: string }) {
  const player = useRef<VideoRef>(null);
  return (
    <VStack>
      <Video source={uri} ref={player} autoplay pictureInPicture layout={{ height: 220 }} />
      <Button
        title="Picture in Picture"
        onPress={() => {
          if (!player.current?.enterPictureInPicture()) console.log("Continuing inline");
        }}
      />
    </VStack>
  );
}
```

`pictureInPictureSupported` reports platform support and player opt-in. Readiness, activity
configuration and system policy can still prevent entry. The method returns false when
unavailable. True means the request was submitted, and iOS can still decline asynchronously.
Keep the player mounted while using PiP. Restore or dismiss it with the system controls.
`onPictureInPictureChange(active)` reports each entry and exit, from the ref, the system button
or the system, and `pictureInPictureActive` reads it. While active the player outlives its view
leaving the window; closing PiP then releases it. Android hides the controller in PiP and sizes
the window to the video.

For a mountable native harness, see [PiPProbe](test/PiPProbe.tsx). Supply a labeled button
and log the support, request and playback position values. Validate the probe with a playable URL on both platforms. Start playback, enter PiP,
return and check that playback position advances and `changed` logged true then false. Repeat without the prop, before
readiness and on a host without PiP. Expect false and uninterrupted inline playback.
Also test the iOS controls button and Android with PiP disabled in app settings.
