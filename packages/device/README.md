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

Installing the package links nothing. nitro-ui links a dependency's native code only when the
package root has a `nitro.json`, and this package has one per API folder instead. List the APIs the
app uses in app.json `modules`, nitro-ui's list of extra native module folders, and add the plugin:

```json
{
  "modules": ["Modules/*", "node_modules/@flyck/device/audio", "node_modules/@flyck/device/haptics"],
  "bundler": { "plugins": ["@flyck/device/plugin"] }
}
```

Then run `nitro-ui prepare`. Keep `"Modules/*"` (nitro-ui's default) when the app has local modules.
The entries are folder patterns relative to the app. When the package manager hoists the package to
a workspace root, point at it there, such as `"../../node_modules/@flyck/device/audio"`.
`"node_modules/@flyck/device/*"` links every API.

APIs left out of `modules` cost nothing: no Swift or Kotlin compiled, no C++ bindings, and for
`review` no Play review library on Android. `@flyck/device/plugin` takes no options. At bundle time it
fails the build when the app imports `@flyck/device/<api>` for an API that `modules` does not link,
naming the line to add. Calls through `flyck/device` are not seen at bundle time; they throw at
runtime with the same instruction.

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
`recording`, `paused`, `interrupted`, `stopping`), `durationMs`, `level` and `levels`.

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
