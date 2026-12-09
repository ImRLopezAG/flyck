import { NitroModules } from "nitro-core";
import type { AudioPlayer, AudioRecorder, HoldGesture } from "./specs/Audio.nitro";

/** The native recorder and player this package drives; tests and other hosts can swap them. */
export interface AudioNatives {
  recorder: () => AudioRecorder;
  player: () => AudioPlayer;
  hold: () => HoldGesture;
}

function create<T>(name: string): T {
  try {
    const Hybrid = NitroModules.getHybridClass(name) as new () => T;
    return new Hybrid();
  } catch (cause) {
    throw new Error(
      'flyck: voice notes need @flyck/device/audio\'s native module. Add "node_modules/@flyck/device/audio" to app.json\'s "modules" and run nitro-ui prepare.',
      { cause },
    );
  }
}

const defaults: AudioNatives = {
  recorder: () => create<AudioRecorder>("audio.AudioRecorder"),
  player: () => create<AudioPlayer>("audio.AudioPlayer"),
  hold: () => create<HoldGesture>("audio.HoldGesture"),
};

let natives: AudioNatives = defaults;

/** Replaces the native recorder and player, such as with fakes in a test. Pass nothing to restore them. */
export function setAudioNatives(next?: Partial<AudioNatives>) {
  natives = { ...defaults, ...next };
}

export const audioNatives = () => natives;
