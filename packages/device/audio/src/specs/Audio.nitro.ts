import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/AudioRecorder";
export * from "#nitro/AudioPlayer";
export * from "#nitro/HoldGesture";

/** What the recorder is doing. `interrupted` is a pause the system made, such as for a call. */
export type NativeRecorderState = "idle" | "recording" | "paused" | "interrupted";

/** What the player is doing. `interrupted` is a pause the system made, such as for a call. */
export type NativePlayerState = "idle" | "playing" | "paused" | "ended" | "interrupted";

export interface NativeRecordOptions {
  /** Samples per second, such as 44100. */
  sampleRate: number;
  /** Encoder bit rate in bits per second, such as 64000. */
  bitRate: number;
  /** 1 for mono, 2 for stereo. */
  channels: number;
}

/** A finished recording: an AAC file in an MPEG-4 container (`.m4a`). */
export interface NativeRecording {
  /** A `file://` URL in the app's files (`flyck-audio/`); it stays until discarded. */
  uri: string;
  durationMs: number;
  /** The file's size in bytes. */
  size: number;
  mimeType: string;
}

/**
 * Records AAC audio to an `.m4a` file: `AVAudioRecorder` on iOS and `MediaRecorder` on Android.
 * The state, time and level are read synchronously, so JavaScript polls them for a live waveform.
 * The microphone permission is asked for through `@flyck/permissions`, not here.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridAudioRecorder" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridAudioRecorder" },
})
export declare class AudioRecorder extends HybridObject {
  public constructor();
  /** Starts a new recording and resolves to its file's URL once the microphone is live. */
  start(options: NativeRecordOptions): Promise<string>;
  pause(): void;
  resume(): void;
  /** Finishes the file and resolves to it. */
  stop(): Promise<NativeRecording>;
  /** Stops and deletes the file. */
  cancel(): void;
  state(): NativeRecorderState;
  /** Recorded time in milliseconds, without the paused stretches. */
  durationMs(): number;
  /** The input level since the last read, from 0 (silence) to 1. */
  level(): number;
  /** How many times the system interrupted this recording. */
  interruptions(): number;
  /** Deletes a finished recording's file, such as one the app decided not to send. */
  discard(uri: string): void;
}

/**
 * Whether a player can keep playing in the background with system controls. `notConfigured` means
 * the app's native project lacks the wiring `flyck setup` writes for the `@flyck/device/plugin`
 * option `"audio": { "backgroundPlayback": true }`; `unsupported` means this OS can't.
 */
export type NativeBackgroundSupport = "available" | "notConfigured" | "unsupported";

/** What the lock screen, Control Center or the media notification shows. Empty strings are left out. */
export interface NativeNowPlaying {
  title: string;
  artist: string;
  album: string;
}

/** A system control the user pressed: lock screen, Control Center, notification, headset or car. */
export type NativeRemoteCommand = "play" | "pause" | "seek" | "skipForward" | "skipBackward";

/**
 * Plays an audio file with seeking: `AVAudioPlayer` on iOS and `MediaPlayer` on Android. With
 * `enableBackground`, it keeps playing when the app leaves the foreground and shows system
 * controls: Now Playing on iOS, a media session and notification from a foreground service on Android.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridAudioPlayer" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridAudioPlayer" },
})
export declare class AudioPlayer extends HybridObject {
  public constructor();
  /** Opens a `file://` URL and resolves to its duration in milliseconds. */
  load(uri: string): Promise<number>;
  play(): void;
  pause(): void;
  seek(positionMs: number): void;
  /** Stops and closes the file. */
  unload(): void;
  state(): NativePlayerState;
  positionMs(): number;
  durationMs(): number;
  /** Whether this app and OS can play in the background with system controls. */
  backgroundSupport(): NativeBackgroundSupport;
  /**
   * Opts this player in to background playback and system controls, or updates what they show.
   * It returns `backgroundSupport()`; anything but `available` changes nothing. Skips move by
   * `skipIntervalMs`. The controls belong to the last opted-in player that played.
   */
  enableBackground(nowPlaying: NativeNowPlaying, skipIntervalMs: number): NativeBackgroundSupport;
  /** Takes the system controls down and stops the background service. `unload()` does this too. */
  disableBackground(): void;
  /** A system control changed playback; the player already applied it. `positionMs` is where it is now. */
  onRemoteCommand?: (command: NativeRemoteCommand, positionMs: number) => void;
}

/** A press-and-hold's phase. `cancelled` is the system taking the touch, such as for a call. */
export type HoldPhase = "began" | "moved" | "ended" | "cancelled";

/**
 * Press-and-hold with the finger's travel, for hold-to-record with slide-to-cancel and lock. A
 * long press reports no position and cannot run beside a pan, so this one gesture reports both.
 * `dx` and `dy` are points from where the press began, in the window; `x` is where the finger is
 * across the view, for scrubbing. With `minimumPressDuration` 0 it begins on touch-down.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridHoldGesture" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridHoldGesture" },
})
export declare class HoldGesture extends HybridObject {
  public constructor();
  /** Seconds the finger must rest before `began`. Defaults to 0.2. */
  minimumPressDuration: number;
  onHold?: (phase: HoldPhase, dx: number, dy: number, x: number) => void;
  /** Listens on `view`, which should have no other gesture recognizers. Replaces an earlier view. */
  attach(view: View): void;
  detach(): void;
}
