# @flyck/device

Device APIs for flyck apps, one entry per API. Each API is its own Nitro module with its own native
code, and an app links only the ones it lists, so an app that never records audio ships no recorder.

| Entry                                           | API                                                         | Native module      |
| ----------------------------------------------- | ----------------------------------------------------------- | ------------------ |
| `@flyck/device/audio`, `@flyck/device/audio/ui` | voice notes: recorder, player, hold gesture, default UI     | `FlyckAudio`       |
| `@flyck/device/bluetooth`                       | Bluetooth LE central: scan, connect, GATT read/write/notify | `FlyckBluetooth`   |
| `@flyck/device/clipboard`                       | read and write text (used by `flyck/device`)                | `FlyckClipboard`   |
| `@flyck/device/haptics`                         | impact, notification and selection feedback                 | `FlyckHaptics`     |
| `@flyck/device/image-picker`                    | PHPicker and the Android Photo Picker                       | `FlyckImagePicker` |
| `@flyck/device/maps`                            | `MapView`: MapKit on iOS, Google Maps SDK on Android        | `FlyckMaps`        |
| `@flyck/device/nfc`                             | NDEF tag reading and writing                                | `FlyckNfc`         |
| `@flyck/device/review`                          | App Store and Play review prompts                           | `FlyckReview`      |

Most apps call clipboard, haptics, the picker and review through `flyck/device`
(`import { haptics } from "flyck/device"`); those helpers load the native module at runtime. Voice
notes are imported from `@flyck/device/audio` directly.

## Install and link

```sh
bun add @flyck/device
```

Add `@flyck/device` to the app and list the modules it uses in the `@flyck/device/plugin` options. That list is the source of truth; `flyck prepare` copies it into app.json `modules`, the folder list nitro-ui links native code from:

```sh
bunx flyck add device
```

```json
{
  "bundler": {
    "plugins": [["@flyck/device/plugin", { "modules": ["haptics", "review"] }]]
  }
}
```

```sh
bunx flyck prepare
```

`flyck prepare` scans the app's imports of `@flyck/device/<module>` and of the `flyck/device` helpers with a real parser (type-only imports, comments and strings don't count; test files do, since `nitro-ui test` bundles them into the app), compares them with the list, rewrites only the device entries of app.json `modules` (other entries, such as `"Modules/*"`, stay where they are), writes `.nitro/flyck-device-modules.json`, then runs `nitro-ui prepare`. It prints each module as linked (`=`), added (`+`) or removed (`-`), and the modules that are unused but declared or used but undeclared:

```txt
flyck prepare: @flyck/device: device modules ([haptics, review]):
flyck prepare: @flyck/device:   + haptics      imported by src/chat/Composer.tsx
flyck prepare: @flyck/device:   + review       imported by src/app/review.ts
flyck prepare: @flyck/device:   added: haptics, review
flyck prepare: @flyck/device:   native code changed: rebuild the app (nitro-ui ios / nitro-ui android).
```

| Option    | Default  | Meaning                                                                                                                                                                        |
| --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `modules` | `"auto"` | A list of `audio`, `bluetooth`, `clipboard`, `file-system`, `haptics`, `image-picker`, `location`, `maps`, `nfc`, `review`, or `"auto"` to link exactly what the code imports. |
| `strict`  | `false`  | A module in the list that nothing imports fails `flyck prepare` (and `--check`) instead of warning. The bundle never checks it (a test bundle sees only part of the app).      |
| `maps`    | none     | `{ "androidApiKeyEnv": "GOOGLE_MAPS_API_KEY" }` or `{ "androidApiKey": "…" }`: the Google Maps key Android needs. See [Maps](#maps-maps).                                      |

A list wins over the imports: a listed module is linked even when nothing imports it yet (a warning, or an error with `strict`). A module the code imports but the list leaves out is always an error, because the call would fail on the device. `flyck prepare --check` writes nothing and fails when app.json is out of date, for CI; `--skip-native` syncs app.json without running `nitro-ui prepare`.

nitro-ui reads `modules` in `nitro-ui prepare`, before any bundler plugin runs, so the plugin can't link code itself; it keeps the bundle honest instead. A build fails when the app imports a module app.json doesn't link. During `nitro-ui start` the plugin follows each file's imports as you edit: when a module's first import appears or its last one goes away, the terminal says a native rebuild is needed and what to run, and `.nitro/flyck-device-modules.json` (gitignored with `.nitro/`) records the modules in use and linked, with `needsPrepare` when they differ. Code and devtools can read the linked list from `virtual:flyck/device/modules` (`export const linked: string[]`).

Installing the package links nothing by itself: nitro-ui links a dependency's native code only when the package root has a `nitro.json`, and `@flyck/device` has one per module folder instead. An app that links only `haptics` builds with no clipboard, review, picker or audio code, and none of Play's review library. When your package manager hoists `@flyck/device` to a workspace root, `flyck prepare` writes entries that point there, such as `"../../node_modules/@flyck/device/haptics"`.

`flyck/device` itself is plain JavaScript, so importing it adds no native code. Calling a helper whose module isn't linked throws an error that says to run `flyck prepare`.

Permissions are separate from linking: the usage strings and manifest entries for the microphone
come from the `@flyck/permissions/plugin` options, not from this package. The picker needs none.

`@flyck/permissions` (for `audio`) and `@flyck/ui` (for `audio/ui`) are optional peers: install them
only for the entries that use them.

## Voice notes (`audio`)

Voice notes for flyck apps: a native recorder and player, a headless API with events and hooks,
and an optional default design. Recordings are AAC in an MPEG-4 container (`.m4a`).

| Platform | Recorder                         | Player          | Hold gesture                   |
| -------- | -------------------------------- | --------------- | ------------------------------ |
| iOS      | `AVAudioRecorder` with metering  | `AVAudioPlayer` | `UILongPressGestureRecognizer` |
| Android  | `MediaRecorder` (`maxAmplitude`) | `MediaPlayer`   | the view's touch stream        |

### Setup

Link `audio` (see above) and add `@flyck/permissions`. The microphone permission goes through `@flyck/permissions`, a peer dependency. Its plugin writes
`NSMicrophoneUsageDescription` and `RECORD_AUDIO` when `app.json` names a `microphone` usage string:

```json
["@flyck/permissions/plugin", { "microphone": "Records voice messages." }]
```

Then run `flyck setup` and `nitro-ui prepare`. `start()` asks for the permission (through
`permissions.request("microphone")`) and rejects when it is not given.

### Layers

1. **Headless** (`@flyck/device/audio`): `createVoiceRecorder`, `createVoicePlayer`,
   `createHoldTracker`, and the hooks `useVoiceRecorder`, `useVoicePlayer`, `useHoldToRecord`. They
   draw nothing.
2. **Default design** (`@flyck/device/audio/ui`): `VoiceRecorderBar`, `VoiceLockHint`, `VoiceNote` and
   `Waveform`, built only on layer 1. `@flyck/ui` is an optional peer used only here. Restyle it with
   `colors` and `labels`, or skip it and draw your own from the same hooks.

### Recording

```tsx
import { useHoldToRecord, useVoiceRecorder } from "@flyck/device/audio";
import { VoiceRecorderBar } from "@flyck/device/audio/ui";

const recorder = useVoiceRecorder({
  onStart: ({ uri }) => {},
  onLevel: (level, snapshot) => {}, // about every 50 ms; snapshot.levels is the live waveform
  onPause: () => {},
  onResume: () => {},
  onInterrupt: () => {}, // a phone call or another app took the audio session
  onStop: (recording) => {},
  onCancel: (reason) => {}, // "user" | "tooShort" | "vetoed"
  // Return false to veto (the file is deleted), or a recording to send in its place.
  onBeforeSend: async (recording) => recording,
  onSend: (recording) => upload(recording),
  onError: (error) => {},
});
const mic = useRef<ViewRef>(null);
const hold = useHoldToRecord(mic, recorder); // press: start, slide left: cancel, slide up: lock, release: send
```

`recorder` has `start()`, `pause()`, `resume()`, `stop()`, `cancel()`, `send()`, `discard(uri)`,
`getSnapshot()` and `subscribe()`; the hook also spreads the snapshot: `state` (`idle`, `starting`,
`recording`, `paused`, `interrupted`, `stopping`), `durationMs`, `level` and `levels`. The snapshot is
backed by a TanStack Store, exposed as `recorder.store` (and `player.store`), so a component can read
one slice with `useSelector(recorder.store, (s) => s.state)` from `flyck/store`.

A `VoiceRecording` is `{ uri, durationMs, size, mimeType, waveform }`, where `waveform` is the levels
heard, from 0 to 1, resampled to `waveformBars` (48) bars, ready to store beside the message. Files
are written to the app's files (`Application Support/flyck-audio` on iOS, `filesDir/flyck-audio` on
Android) and stay until `discard(uri)`.

Options: `sampleRate` (44100), `bitRate` (64000), `channels` (1), `tickMs` (50), `liveBars` (80),
`waveformBars` (48), `minDurationMs` (500), `maxDurationMs` (15 minutes), `startTimeoutMs` (8000) and
`requestPermission`.

### Playing

```tsx
import { useVoicePlayer } from "@flyck/device/audio";
import { VoiceNote } from "@flyck/device/audio/ui";

const player = useVoicePlayer(uri, {
  knownDurationMs: 4200,
  onPlay: () => {},
  onPause: () => {},
  onPlaybackProgress: (positionMs, durationMs) => {},
  onEnd: () => {},
  onInterrupt: () => {},
});
<VoiceNote player={player} waveform={stored.waveform} />;
```

The player has `load()`, `play()`, `pause()`, `toggle()`, `seek(ms)` and `seekToFraction(0..1)`; its
snapshot is `state`, `positionMs`, `durationMs` and `progress`. Starting one player pauses any other
(`exclusive: false` turns that off). `VoiceNote`'s waveform is scrubbable: a touch or drag on it
seeks.

### Background playback and system controls

Playback stops with the app unless you opt in. Turn the host wiring on in the plugin options, run
`flyck setup` and rebuild the app:

```json title="app.json"
["@flyck/device/plugin", { "modules": ["audio"], "audio": { "backgroundPlayback": true } }]
```

`flyck setup` adds `audio` to iOS's `UIBackgroundModes`, and on Android the
`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` and `WAKE_LOCK` permissions and a
`mediaPlayback` foreground service, between markers it removes again when the option goes off.
The iOS mode stays, because video Picture in Picture uses it too. Then opt each player in:

```tsx
const player = useVoicePlayer(uri, {
  backgroundPlayback: { title: "Episode 4", artist: "Flyck", skipIntervalMs: 15_000 },
  onRemoteCommand: (command, positionMs) => {},
});
player.background; // "active", or "notConfigured" / "unsupported" while it plays as before
player.setBackgroundPlayback(false); // or new details for the controls
```

An opted-in player plays on with the screen locked or the app in the background, and the lock
screen, Control Center, media notification, headset and car controls play, pause, seek and skip
it. It owns those controls from when it plays until it is unloaded, disposed or turned off.
`onRemoteCommand` runs after the player applied the command and fired `onPlay`, `onPause` or
`onPlaybackProgress`. On iOS it uses the `playback` category, unless a recorder holds the session,
and keeps the session through a pause so the lock screen can resume it. On Android it takes lasting
audio focus and runs a foreground service with a media notification while it plays. Android 12 and
later refuse to start that service from the background, so a resume from a headset while the app
is cached plays without it. Artwork is not shown yet.

### Your own design

Everything the default design does comes from the headless layer, so a custom one needs nothing
else: draw `snapshot.levels` as bars, show `formatDuration(durationMs)`, and attach
`useHoldToRecord` to any view. `createHoldTracker` is the pure state machine behind it (`start`,
`slide`, `lock`, `cancel`, `send`), for a gesture of your own or a test. `setAudioNatives` swaps the
native recorder, player and gesture for fakes in unit tests.

### Audio session and interruptions

iOS uses the `playAndRecord` category with the speaker as the default route (`playback` for an
opted-in background player), and pauses a recording or playback when the session is interrupted.
Android requests transient audio focus (lasting focus in the background) and pauses on focus loss. Either way the state becomes `interrupted` and `onInterrupt` runs;
`resume()` or `play()` carries on.

### Audio on simulators

An iOS Simulator whose host has no microphone access (or no input device) can block
`AVAudioRecorder.record()`. `start()` then rejects after `startTimeoutMs` with "the microphone did
not start" instead of hanging. Android emulators record silence, so waveforms are flat.

## Hardware: Bluetooth, NFC and maps

These three are opt-in twice. Linking the module is the first step, as for any other. The second is
the consent text or credentials it can't run without, and `flyck prepare` fails until it is there:

| Module      | Also needs                                                                       | Why                                                                                      |
| ----------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `bluetooth` | `"bluetooth": "<why>"` in the `@flyck/permissions/plugin` options                | iOS ends an app that touches Core Bluetooth without `NSBluetoothAlwaysUsageDescription`. |
| `nfc`       | `"nfc": "<why>"` in the `@flyck/permissions/plugin` options                      | iOS needs `NFCReaderUsageDescription` and the tag-reading entitlement.                   |
| `maps`      | `"maps": { "androidApiKeyEnv": "…" }` in these options, when there is `android/` | The Google Maps SDK throws without a key. MapKit on iOS needs none.                      |

```json
{
  "bundler": {
    "plugins": [
      [
        "@flyck/device/plugin",
        { "modules": ["bluetooth", "maps", "nfc"], "maps": { "androidApiKeyEnv": "GOOGLE_MAPS_API_KEY" } }
      ],
      ["@flyck/permissions/plugin", { "bluetooth": "Pair your heart-rate strap.", "nfc": "Read your transit card." }]
    ]
  }
}
```

```sh
bunx flyck prepare && GOOGLE_MAPS_API_KEY=… bunx flyck setup
```

`flyck setup` writes what each option declares and removes it again when the option goes:

- `bluetooth`: `NSBluetoothAlwaysUsageDescription`; on Android `BLUETOOTH_SCAN` (marked
  `neverForLocation`), `BLUETOOTH_CONNECT`, the pre-Android-12 `BLUETOOTH`, `BLUETOOTH_ADMIN` and
  `ACCESS_FINE_LOCATION` (each `maxSdkVersion="30"`, unless the `location` option already asks for
  precise location), and `android.hardware.bluetooth_le` as not required.
- `nfc`: `NFCReaderUsageDescription`, `com.apple.developer.nfc.readersession.formats = ["TAG"]` in
  the app's entitlements (App Store builds refuse `NDEF`), and on Android `android.permission.NFC`
  with `android.hardware.nfc` as not required.
- `maps`: the key as `com.google.android.geo.API_KEY` meta-data in the Android manifest. With
  `androidApiKeyEnv` the key stays out of app.json, but it is still in the built APK, as with every
  Android Maps key: restrict it to the app's package and signing certificate in the Google Cloud
  console. An unset variable fails `flyck setup` rather than building a map that can't load.

None of this changes anything for an app that doesn't opt in: no option, no declaration, no prompt.
Hardware marked not required keeps the app installable on devices without it.

### Bluetooth LE (`bluetooth`)

Central role with GATT: `CoreBluetooth` on iOS, the framework `BluetoothGatt` on Android (no Google
Play services). It asks for the `bluetooth` permission through `@flyck/permissions` when a scan or
connection starts, never at launch, and never shows the "turn on Bluetooth" alert. On iOS it doesn't
create a Core Bluetooth manager before access is granted, since that alone prompts. Before Android
12 the system requires precise location for scans, so the prompt there is the location one.

```ts
import { closeBluetooth, connect, scanForDevices, BluetoothError } from "@flyck/device/bluetooth";

const scan = scanForDevices((device) => setDevices((list) => [...list, device]), {
  services: ["180d"], // heart rate; 16-bit SIG UUIDs expand
  timeout: 15_000,
  onError: (error) => setProblem(error.code), // "permission-denied" | "unsupported" | "powered-off" | …
});

const strap = await connect(device.id, {
  onDisconnect: () => setStatus("out of range"), // not called after strap.disconnect()
});
await strap.services(); // discover before reading or writing
const reading = await strap.monitor("180d", "2a37", (value) => setRate(new Uint8Array(value)[1]));

// Screen teardown
reading.remove();
await strap.disconnect();
scan.remove();
await closeBluetooth(); // or end everything at once
```

`getBluetoothState()` reads the radio without prompting (`unauthorized` until access is granted)
and `onBluetoothStateChange` follows it. Every failure is a `BluetoothError` with `code`:
`permission-denied`, `unsupported` (no Bluetooth LE: the iOS Simulator, some emulators),
`powered-off`, `timeout`, `not-connected`, `not-found`, `disconnected`, `busy` or `gatt`. A device
without Bluetooth gets `unsupported` before any prompt. One scan runs at a time; Android also
silently refuses more than five scan starts in 30 seconds.

### NFC (`nfc`)

NDEF tags: Core NFC's reader session on iOS (iPhone 7 and later; the system shows its scan sheet
with `alertMessage`), reader mode on Android. NFC has no runtime permission on either platform; a
session runs only while you wait on `readTag` or `writeTag`.

```ts
import { cancelNfc, isNfcSupported, Ndef, readTag, writeTag } from "@flyck/device/nfc";

if (!isNfcSupported()) return showQrFallback();
const tag = await readTag({ alertMessage: "Hold your card near the top of the phone.", signal });
const url = tag.records.map(Ndef.readUri).find(Boolean);
await writeTag([Ndef.uri("https://example.com/menu"), Ndef.text("Table 4")]);
```

Errors are `NfcError` with `code`: `unsupported`, `disabled` (Android: NFC off in Settings),
`cancelled` (the user closed the sheet, `cancelNfc()`, the `signal` aborted, or the Android app
left the foreground, which ends reader mode), `timeout` (30 s by default; iOS stops at 60 s),
`busy`, `read-only`, `too-large`, `not-ndef` or `io` (usually the tag moved away). Tag ids are
Android-only; iOS reader sessions don't expose them.

### Maps (`maps`)

`MapView` is a native view: MapKit's `MKMapView` on iOS, the Google Maps SDK on Android.

```tsx
import { getMapsAvailability, MapView, type MapViewRef } from "@flyck/device/maps";

const maps = getMapsAvailability(); // { provider: "apple" | "google", available, error }
if (!maps.available) return <AddressList />; // no key, or no Google Play services

<MapView
  ref={map}
  style={{ flex: 1 }}
  region={{ latitude: 18.47, longitude: -69.9, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
  markers={stores.map((s) => ({ id: s.id, latitude: s.lat, longitude: s.lng, title: s.name }))}
  showsUserLocation={locationAllowed}
  onMarkerPress={(id) => openStore(id)}
  onError={(error) => report(error.code)}
/>;
map.current?.animateToRegion(next, 300);
```

It never asks for location permission: with `showsUserLocation` and no access it calls `onError`
with code `permission` and leaves the dot off; ask with `permissions.request("location")` first.
Other codes are `configuration` (Android without a key), `unavailable` (Android without Google Play
services) and `map`. On Android the map follows the activity's lifecycle while on screen, pauses
off screen and is destroyed with the view.

### Validating on hardware

The repository includes a [physical device check screen](test/hardware/HardwareChecks.tsx).
It calls the public APIs directly. Use a dedicated test app because ending a Bluetooth check
closes all of the app's Bluetooth connections. Do not install any native overrides.

1. In a Flyck app with `@flyck/ui`, `@flyck/permissions` and `@flyck/device`, copy the entire
   `packages/device/test/hardware` directory into `src/hardware`. Import `HardwareChecks` from
   `../hardware/HardwareChecks` in `src/routes/index.tsx` and use it as the route's `component`.
   Keep the app's existing plugins and add the hardware options above. Use consent strings
   describing the test. Prepare, set up and rebuild for each physical phone. For iOS, enable
   Near Field Communication Tag Reading on the signing profile. For Android, use a restricted
   Maps SDK key and Google Play services.
2. On a separate BLE peripheral advertise service `2dd8e330-2634-4ec0-9cd3-69f732524861`.
   Expose readable characteristic `2dd8e331-2634-4ec0-9cd3-69f732524861` with one byte
   `0x2a`. **Read BLE characteristic** must discover, connect, read the expected byte and
   disconnect. Change the byte and repeat to check `unexpected-value`.
3. Prepare a physical NDEF tag with a Text record containing exactly `flyck-check`.
   Choose **Read NFC text** and hold the tag near the reader. Repeat with another text
   record to check `unexpected-tag`. The screen never writes tags or peripherals.
4. Choose **Load map**. Wait for the provider's ready event, inspect the street tiles,
   then tap the center pin. A provider availability check alone cannot pass. If tiles
   are blank, leave the pin untouched and record the timeout with a screenshot.
5. Capture each `FLYCK_HARDWARE` JSON line from app logs alongside the build SHA, phone
   model, OS version and operator observations. Each attempt records UTC start, elapsed
   milliseconds, completed steps, outcome and code. Keep one set per phone and repeat
   after a cold launch. No device identifiers, payloads, key or location are logged.
   `blocked` requires fixing the prerequisite, `cancelled` requires a rerun, and `fail`
   includes timeouts (45 seconds overall, earlier for native operations). A missing
   line means unverified. Only a physical run with the expected observations and a
   `pass` counts. Unit tests exercise the reporting logic separately.

#### Additional manual coverage

Unit tests cover the JavaScript layer, plugin checks and setup output, and pin the native consent
and teardown rules; they can't exercise radios. Before release, check on real devices (simulators
and most emulators have no Bluetooth LE or NFC, which is itself a check of the `unsupported` path):

1. **Consent**: a fresh install shows no Bluetooth or location prompt on launch.
   Deny Bluetooth access when scanning: the call fails with `permission-denied`, no crash. On iOS,
   no "turn on Bluetooth" alert appears.
2. **Bluetooth**: scan finds a known peripheral (a heart-rate strap or an nRF Connect advertiser);
   connect, `services()`, read, write with and without response, and `monitor` deliver values.
   Turn Bluetooth off mid-session: `onDisconnect` fires and calls reject with `not-connected`.
   Leave the screen: `closeBluetooth()` stops the scan (the peripheral's advertiser sees the
   central go) and the link drops.
3. **NFC**: read an NDEF tag with a URI and text record, write one, try a locked tag (`read-only`)
   and a too-small one (`too-large`). Android: background the app mid-session, it rejects with
   `cancelled`; turn NFC off, it rejects with `disabled`.
4. **Maps**: iOS shows tiles with no key. Android with the key shows tiles; in a separate negative-test build omit the manifest key after
   setup and rebuild: `getMapsAvailability()` reports `configuration` and the view reports it instead of
   crashing. On a device without Google Play services it reports `unavailable`.
5. **Teardown**: navigate away and back several times while scanning, monitoring and showing a
   map; no leaked scans, links or map instances (Xcode memory graph, Android Studio profiler).
