# @flyck/telemetry

## 0.0.1-alpha.1

### Patch Changes

- a981d1a: Stop queued links and restoration when a window disconnects. Resume sockets on window promotion and respect offline backoff. Avoid duplicate image requests and allow feature flags to refresh after a synchronous provider failure. Discard pending telemetry and route context on consent revocation.
- f5ef71d: Expose package startup timings and separate JavaScript and native scheduling delays through the development performance stream.
- 19a5b1e: The development performance stream reports native GPU time separately from display callback intervals. On Android 12 and later this is each frame's GPU time from FrameMetrics. On iOS devices it is the GPU time charged to the app process. Presentation time is always reported as unavailable, because the probes do not own the rendered surfaces. GPU time that can't be measured is reported as unavailable with a reason: `platformUnsupported`, `osTooOld`, or a missing native module.
- 0e4bdd4: Native listeners no longer outlive the JavaScript runtime that registered them. After a reload in development or a runtime restart, the app state, incoming URL, accessibility, network, screen capture, foreground notification, response, push token, Live Activity, transfer, background task, silent push, incoming share, connectivity, location and clipboard listeners used to keep calling the closed runtime, which logged "the underlying `Dispatcher` has already been destroyed" for each event. Purchases also kept requerying Play every 30 seconds for each closed runtime. Each listener is now removed when its runtime closes: through Nitro UI's runtime resources on Android (`RuntimeListeners`), and when the runtime releases the Hybrid object on iOS.
- fb24b4f: Telemetry no longer collects events without consent, clears the stored queue when consent is revoked, and keeps the queue bounded, prunes removed adapters and recovers from corrupt storage.
- d67968a: The no-op telemetry module (used when the root declares no telemetry) now includes `resetIdentity`, so sign-out no longer throws.
- 2453aaa: Navigation telemetry no longer keeps every preloaded route key for the whole session.
- e71b930: `screen_view` is now recorded when a screen gains focus and names the screen being entered; before, it was recorded when the screen was left, one navigation late. Time on screen moves to an `event` named `screen_leave`, recorded when the screen loses focus, with the same route id, the screen's name in `screen` and `durationMs`. Adapters that forward events, such as PostHog, now also send `screen_leave`.
- Updated dependencies [bc4f34f]
- Updated dependencies [c1ed34a]
- Updated dependencies [9750882]
- Updated dependencies [421ac2d]
- Updated dependencies [a981d1a]
- Updated dependencies [fcf07d1]
- Updated dependencies [fd53a59]
- Updated dependencies [9a5f0bc]
- Updated dependencies [82c43f1]
- Updated dependencies [8205d83]
- Updated dependencies [0bb88f4]
- Updated dependencies [279b1fb]
- Updated dependencies [cc30e0e]
- Updated dependencies [8ae65e6]
- Updated dependencies [8fe78ad]
- Updated dependencies [e0c2269]
- Updated dependencies [a981d1a]
- Updated dependencies [93c021f]
- Updated dependencies [d3faf06]
- Updated dependencies [27bb1f4]
- Updated dependencies [fca3ae1]
- Updated dependencies [f5ef71d]
- Updated dependencies [19a5b1e]
- Updated dependencies [f9abbd7]
- Updated dependencies [73d079d]
- Updated dependencies [ea1ddc4]
- Updated dependencies [ccb84fe]
- Updated dependencies [16c8317]
- Updated dependencies [0bd5c4e]
- Updated dependencies [40aa498]
- Updated dependencies [c30a58f]
- Updated dependencies [a981d1a]
- Updated dependencies [8f5242d]
- Updated dependencies [e6c2c64]
- Updated dependencies [cd72b0c]
- Updated dependencies [c03b5b8]
- Updated dependencies [2ec6af8]
- Updated dependencies [c3d7879]
- Updated dependencies [84b9c2a]
- Updated dependencies [8b4d3c1]
- Updated dependencies [0e4bdd4]
- Updated dependencies [ce8fee0]
- Updated dependencies [14e5d2d]
- Updated dependencies [71980e6]
- Updated dependencies [4984930]
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - flyck@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
