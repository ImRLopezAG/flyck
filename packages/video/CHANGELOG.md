# @flyck/video

## 0.0.1-alpha.1

### Patch Changes

- 022edf2: Add system document scanning and on-device text recognition, opt-in background playback with system media controls, and picture-in-picture lifecycle improvements. Reject blank Bluetooth and NFC usage descriptions during preparation.
- 09e63d7: A new package, `@flyck/video`, adds a `Video` view that plays files, progressive downloads and HLS streams: `AVPlayer` on iOS, shown with the system controls when `controls` is on, and Media3 ExoPlayer with `PlayerView` on Android. It takes `source` (a URL or `{ uri, headers }`), `controls`, `autoplay`, `loop`, `muted` and `contentFit`, reports `onStatus` (with the duration), `onProgress` and `onEnd`, and a ref plays, pauses, seeks and replays. Add it with `bunx flyck add video`; apps without it ship none of its native code.
