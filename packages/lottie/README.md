# @flyck/lottie

Play a bundled vector animation on iOS and Android. Airbnb Lottie renders frames natively.
Only apps that install this package link Lottie 4.6.0 on iOS and 6.7.1 on Android.

Run `bunx flyck add lottie` and rebuild the native app. Hot reload alone cannot install a native view.
The package includes a one-second pulse you can use to check the integration.

```tsx
import { useRef } from "react";
import { Motion } from "flyck/motion";
import { Lottie, type LottieRef } from "@flyck/lottie";
import pulse from "@flyck/lottie/pulse.json";

export function Pulse() {
  const player = useRef<LottieRef>(null);
  return (
    <Motion.View initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <Lottie ref={player} source={pulse} autoplay loop layout={{ width: 96, height: 96 }} />
    </Motion.View>
  );
}
```

Replace the pulse import with your own local JSON import. Use a self-contained shape animation,
either an imported object or its JSON text. URLs, external image folders and dotLottie archives
are unsupported. Set a layout size. The view preserves the aspect ratio.

- `autoplay` starts each new source once. Both `autoplay` and `loop` default to false. `speed` is a positive multiplier, defaulting to 1.
- Call `player.current?.play()` to start or resume, `pause()` to hold, or `cancel()` to reset an active or paused run. Commands before readiness are queued. A completed animation plays again from the start.
- `seek(0.5)` pauses halfway. Read `player.current?.progress` for a snapshot. Values are clamped to 0–1. Passing the `progress` prop controls a still frame and disables playback and imperative seeks until removed.
- `onReady()` follows decoding. `onError(message)` reports a native decode failure. Replace the source to retry. A missing native installation throws during mounting.
- `onComplete()` fires once at the natural end. Loops run until stopped. Explicit cancellation, source replacement or switching an active run to a still frame calls `onCancel()` once. Unmount pauses silently and discards late callbacks.
- Flyck's live Reduce Motion setting selects the final frame unless an explicit progress value is supplied. Call `play()` to restart after the setting is disabled. Native playback suspends in the background.

## Native verification

After rebuilding both hosts, mount Pulse, check the loop and background restoration, then remove
`loop` and verify one completion. Pause and seek during playback, swap the source, unmount while
loading and toggle Reduce Motion. Check that malformed JSON reaches `onError`.
