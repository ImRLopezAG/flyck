// The headless voice-note API: a recorder and a player, their snapshots and event hooks. It draws
// nothing; `@flyck/device/audio/ui` is the optional default design built on it.
export {
  createVoiceRecorder,
  requestMicrophone,
  type CancelReason,
  type RecorderSnapshot,
  type RecorderState,
  type VoiceRecorder,
  type VoiceRecorderEvents,
  type VoiceRecorderOptions,
  type VoiceRecording,
} from "./recorder";
export {
  createVoicePlayer,
  type BackgroundPlaybackOptions,
  type BackgroundStatus,
  type PlayerSnapshot,
  type PlayerState,
  type VoicePlayer,
  type VoicePlayerEvents,
  type VoicePlayerOptions,
  type RemoteCommand,
} from "./player";
export { useHoldToRecord, useVoicePlayer, useVoiceRecorder, type HoldToRecordState } from "./hooks";
export { createHoldTracker, type HoldAction, type HoldTracker, type HoldTrackerOptions } from "./hold";
export { downsample, formatDuration, positionAt, voiceNoteProgress } from "./waveform";
export { setAudioNatives, type AudioNatives } from "./native";
export type {
  AudioPlayer,
  AudioRecorder,
  HoldGesture,
  HoldPhase,
  NativeBackgroundSupport,
  NativeNowPlaying,
  NativePlayerState,
  NativeRemoteCommand,
  NativeRecorderState,
  NativeRecording,
  NativeRecordOptions,
} from "./specs/Audio.nitro";
