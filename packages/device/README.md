# @flyck/device

Device APIs for flyck apps, one entry per API. Each API is its own Nitro module with its own native
code, and an app links only the ones it lists, so an app that never records audio ships no recorder.

| Entry                                           | API                                                     | Native module      |
| ----------------------------------------------- | ------------------------------------------------------- | ------------------ |
| `@flyck/device/audio`, `@flyck/device/audio/ui` | voice notes: recorder, player, hold gesture, default UI | `FlyckAudio`       |
| `@flyck/device/clipboard`                       | read and write text (used by `flyck/device`)            | `FlyckClipboard`   |
| `@flyck/device/haptics`                         | impact, notification and selection feedback             | `FlyckHaptics`     |
| `@flyck/device/image-picker`                    | PHPicker and the Android Photo Picker                   | `FlyckImagePicker` |
| `@flyck/device/review`                          | App Store and Play review prompts                       | `FlyckReview`      |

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

| Option    | Default  | Meaning                                                                                                                                                                   |
| --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `modules` | `"auto"` | A list of `audio`, `clipboard`, `haptics`, `image-picker`, `review`, or `"auto"` to link exactly what the code imports.                                                   |
| `strict`  | `false`  | A module in the list that nothing imports fails `flyck prepare` (and `--check`) instead of warning. The bundle never checks it (a test bundle sees only part of the app). |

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

### Your own design

Everything the default design does comes from the headless layer, so a custom one needs nothing
else: draw `snapshot.levels` as bars, show `formatDuration(durationMs)`, and attach
`useHoldToRecord` to any view. `createHoldTracker` is the pure state machine behind it (`start`,
`slide`, `lock`, `cancel`, `send`), for a gesture of your own or a test. `setAudioNatives` swaps the
native recorder, player and gesture for fakes in unit tests.

### Audio session and interruptions

iOS uses the `playAndRecord` category with the speaker as the default route, and pauses a
recording or playback when the session is interrupted. Android requests transient audio focus
and pauses on focus loss. Either way the state becomes `interrupted` and `onInterrupt` runs;
`resume()` or `play()` carries on.

### Simulators

An iOS Simulator whose host has no microphone access (or no input device) can block
`AVAudioRecorder.record()`. `start()` then rejects after `startTimeoutMs` with "the microphone did
not start" instead of hanging. Android emulators record silence, so waveforms are flat.
