# Mobile diagnostics

Development builds can attribute startup time to packages and tell JS stalls apart from native main thread contention. Everything below goes through the development performance stream (`observePerf` in `flyck/kit`), which also feeds DevTools. Use `observePerf` directly for package and stall samples. The current panel does not display those sample kinds. The stream stays on the device or development machine: nothing is persisted or sent to a telemetry vendor, and every label comes from a fixed list. Release builds drop it at bundle time (`__DEV__` is false), which `packages/flyck/src/entry/treeShaking.test.ts` checks.

## Collect evidence

1. Run a development build on the device you are investigating. A simulator or emulator shares the host's CPU, so its contention figures say little about a phone.
2. For native attribution, install `@flyck/telemetry`. Its native module runs the main thread watchdog whether or not the user has given telemetry consent, because nothing it measures leaves the stream. Without it, every JS stall is `nativeUnobserved`.
3. Call `observePerf` with a sample listener and call the returned function to unsubscribe. Startup marks and the cold start record are replayed to each new observer in the order they were recorded, so connecting after launch loses nothing that was kept.

```ts
import { observePerf, perfEarlyDropped } from "flyck/kit";

const stop = observePerf((sample) => {
  if (sample.kind === "package" || sample.kind === "stall") console.log(sample);
});
console.log("Dropped during startup", perfEarlyDropped());
// Call stop() when you finish inspecting the stream.
```

## Startup

| Sample                                           | What it measures                                                                                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `startup` `js` `bundleLoad`/`splash`/`firstDraw` | Time since flyck's own modules were evaluated.                                                                    |
| `startup` `native` `processToFirstDraw`          | From OS process start to two display ticks after the first commit. Requires a connected native telemetry module.  |
| `package` `register`                             | When a package's extension was defined (`atMs`) and how long since the previous registration (`sincePreviousMs`). |
| `package` `bootstrap`/`connect`                  | Duration of the package's synchronous `bootstrap` (once, at entry) or `connect` (per router) hook.                |

Use `sincePreviousMs` with care. Package registrations happen while the app's router module and its imports are evaluated. The gap before a registration includes every module evaluated in between, including shared or app modules. Work that a hook starts asynchronously is not included in its duration. Package labels are first-party names. Any other extension is reported as `(other)`, so app or third-party names are never relayed.

## Cold start window

Loading the profiler with the registry moves the JS timing origin earlier than in previous versions. Avoid comparing those marks across this change.

The window opens with the first package registration and closes 2 s after the first draw, or 20 s after opening, whichever comes first. While it is open, stall detection runs even if nothing is observing. Package timings, stall windows and stall unavailability are kept, up to 64 samples. The earliest ones are kept and later ones are counted as dropped (`perfEarlyDropped()`). Once the window closes, detection runs only while someone observes and stops with the last observer.

## Stalls

There are two independent detectors, and each one keeps time on its own clock.

- **JS** (`stall` `js`): a chained 50 ms timer on the JS thread. A run that arrives at least 50 ms late counts as a stall from when it was due to when it ran. It shows that the JS thread could not run the timer on time. It does not show why.
- **Native** (`stall` `native` `main`): a watchdog on its own background queue (iOS) or `HandlerThread` (Android). Every 50 ms it posts one probe at a time to the main thread and records how long the probe waited. It also records when its own timer fires at least 50 ms late (`schedulerDelays`): at those moments the process or device was not scheduling threads on time. Each native platform keeps the eight longest episodes of each kind per window. A probe still waiting when a window closes is reported up to then, so a blocked main thread never looks quiet.

The native timestamps are taken on the watchdog thread. A native window that reaches JS late, for example because JS was stalled, does not change the measured native durations. Late windows can leave JS stalls unattributed. Each JS stall is matched against the native windows covering the same span of Unix time:

| Attribution              | Meaning                                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nativeMainOverlap`      | The watchdog saw the main thread blocked during the stall. Look for synchronous JS-to-native calls and main thread work, such as layout, images or I/O. |
| `nativeSchedulerOverlap` | The main thread wasn't seen blocked, but the watchdog itself ran late: CPU contention, thermal throttling or suspension.                                |
| `noNativeStall`          | The watchdog covered the whole stall and saw neither. Inspect JS work such as rendering, parsing or a long loop.                                        |
| `nativeUnobserved`       | No native coverage for the span: no telemetry module, a native binary from before the watchdog, a coverage gap, or a window that dropped episodes.      |

Overlap is timing, not cause: either thread may have been waiting on the other. Each JS stall window also gives the phase in which its longest stall was detected: `startup` (before the first draw), `navigation` (while a navigation was pending) or `steady`. Quiet windows are not streamed. The `unavailable` samples `jsStall` and `mainThreadStall` say why a detector is not running.

## Limits

- Resolution is the 50 ms probe interval. A native episode's wait is a lower bound on how long the main thread was busy, and stalls shorter than 50 ms are not counted. Use the `frames` display callback windows for frame-level jank.
- Matching uses wall clock time on both sides. A clock adjustment during a session can shift a match by the size of the adjustment.
- The watchdog measures with uptime on both platforms (`DispatchTime`, `SystemClock.uptimeMillis`), which stops while the device sleeps. A span that includes device sleep is not measured natively, so its JS stalls count as `nativeUnobserved`.
- A stall that straddles a native window boundary is counted in both windows.
- JS windows wait up to 3 s for native coverage. After that, they are attributed with whatever coverage has arrived.
- Native work before the JS bundle runs is covered only by `processToFirstDraw`. The watchdog starts when the bundle installs the telemetry probe.
- Overhead while running: one 50 ms timer on the JS thread, one watchdog wake-up every 50 ms with at most one queued main thread block, and one native-to-JS callback per second. This has not been measured on devices. Validate it on the hardware you care about before relying on a figure.

## Platform paths

- iOS: `TelemetryMainThreadWatchdog` in `packages/telemetry/ios/HybridRouterTelemetry.swift`.
- Android: `MainThreadWatchdog` in `packages/telemetry/android/src/main/java/com/margelo/nitro/flyck_telemetry/HybridRouterTelemetry.kt`. The runtime close releases it through `RuntimeListeners`.

Both are started off the main thread, so a busy main thread cannot delay its own watchdog. Neither has been compiled or run on a device as part of this change. iOS and Android builds, lifecycle (reload, background and foreground), attribution on real workloads, and overhead still need device runs.
