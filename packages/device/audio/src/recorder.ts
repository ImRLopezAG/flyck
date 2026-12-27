import { createStore, type Readable } from "@tanstack/store";
import { isAllowed, permissions } from "@flyck/permissions";
import { audioNatives } from "./native";
import type { AudioRecorder } from "./specs/Audio.nitro";
import { downsample } from "./waveform";

/** What the recorder is doing. `interrupted` is a pause the system made, such as for a call. */
export type RecorderState = "idle" | "starting" | "recording" | "paused" | "interrupted" | "stopping";

/** A finished voice note: an AAC file in an MPEG-4 container (`.m4a`). */
export interface VoiceRecording {
  /** A `file://` URL in the app's files (`flyck-audio/`). It stays until `discard` or the app deletes it. */
  uri: string;
  durationMs: number;
  /** The file's size in bytes. */
  size: number;
  mimeType: string;
  /** The levels heard while recording, from 0 to 1, resampled to `waveformBars` bars. */
  waveform: number[];
}

/** What the recorder shows at a moment; the same object until something changes. */
export interface RecorderSnapshot {
  state: RecorderState;
  durationMs: number;
  /** The latest input level, from 0 to 1. */
  level: number;
  /** The most recent levels, oldest first, at most `liveBars` of them: the live waveform. */
  levels: readonly number[];
}

/** Why a recording ended without a file. */
export type CancelReason = "user" | "tooShort" | "vetoed";

/**
 * Hooks into each step of a recording, so a custom UI can follow it or change what happens. Each
 * one is optional.
 */
export interface VoiceRecorderEvents {
  /** The microphone is live; `uri` is where the file is being written. */
  onStart?(info: { uri: string }): void;
  /** A new input level, about every `tickMs`. Draw a live waveform from `snapshot.levels`. */
  onLevel?(level: number, snapshot: RecorderSnapshot): void;
  onPause?(): void;
  onResume?(): void;
  /** The system paused the recording, such as for a phone call. `resume()` carries on. */
  onInterrupt?(): void;
  /** The file is finished. Sending is a separate step: see `send()` and `onBeforeSend`. */
  onStop?(recording: VoiceRecording): void;
  /** The recording ended without a file to send, and why. Its file is deleted. */
  onCancel?(reason: CancelReason): void;
  /**
   * Runs before `send()` hands the recording on. Return `false` to veto it (its file is deleted),
   * or a recording to send in its place, such as one moved to permanent storage. Returning
   * nothing sends it as is. It may be async.
   */
  onBeforeSend?(recording: VoiceRecording): VoiceRecording | false | void | Promise<VoiceRecording | false | void>;
  /** The recording `send()` resolved to, after `onBeforeSend`. */
  onSend?(recording: VoiceRecording): void;
  onError?(error: unknown): void;
}

export interface VoiceRecorderOptions extends VoiceRecorderEvents {
  /** Samples per second. Defaults to 44100. */
  sampleRate?: number;
  /** Encoder bit rate. Defaults to 64000, about 8 KB per second. */
  bitRate?: number;
  /** 1 for mono (the default) or 2. */
  channels?: number;
  /** How often levels and time are read, in milliseconds. Defaults to 50. */
  tickMs?: number;
  /** How many recent levels `snapshot.levels` keeps for the live waveform. Defaults to 80. */
  liveBars?: number;
  /** How many bars `VoiceRecording.waveform` has. Defaults to 48. */
  waveformBars?: number;
  /** A shorter recording is cancelled with reason `tooShort`. Defaults to 500. */
  minDurationMs?: number;
  /** A recording stops itself here. Defaults to 15 minutes. */
  maxDurationMs?: number;
  /** `start()` gives up when the microphone is not live by then. Defaults to 8000. */
  startTimeoutMs?: number;
  /**
   * Asks for the microphone and resolves to whether it may be used. Defaults to
   * `permissions.request("microphone")` from @flyck/permissions.
   */
  requestPermission?: () => Promise<boolean>;
}

export interface VoiceRecorder {
  /** Asks for the microphone if needed, then starts. Rejects when the permission is not given. */
  start(): Promise<void>;
  pause(): void;
  /** Carries on after `pause()` or an interruption. */
  resume(): void;
  /** Finishes the file. Resolves to it, or to undefined when it was too short (then cancelled). */
  stop(): Promise<VoiceRecording | undefined>;
  /** Stops and deletes the file. */
  cancel(): void;
  /** Stops, runs `onBeforeSend`, then `onSend`. Resolves to what was sent, or undefined. */
  send(): Promise<VoiceRecording | undefined>;
  /** Deletes a finished recording's file, such as a sent voice note the user deleted. */
  discard(uri: string): void;
  getSnapshot: () => RecorderSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** The snapshot as a `@tanstack/store` store, for `useSelector` from `flyck/store`. */
  readonly store: Readable<RecorderSnapshot>;
  /** Replaces the event hooks, such as from a component's latest render. */
  setEvents(events: VoiceRecorderEvents): void;
  /** Cancels any recording and stops polling. */
  dispose(): void;
}

/** Asks @flyck/permissions for the microphone. */
export const requestMicrophone = async () => isAllowed(await permissions.request("microphone"));

/** A headless voice recorder. It draws nothing: build any UI from its snapshot and events. */
export function createVoiceRecorder(options: VoiceRecorderOptions = {}): VoiceRecorder {
  const {
    sampleRate = 44100,
    bitRate = 64000,
    channels = 1,
    tickMs = 50,
    liveBars = 80,
    waveformBars = 48,
    minDurationMs = 500,
    maxDurationMs = 15 * 60 * 1000,
    startTimeoutMs = 8000,
    requestPermission = requestMicrophone,
  } = options;
  let events: VoiceRecorderEvents = options;
  let native: AudioRecorder | undefined;
  const subscriptions = new Set<() => void>();
  let snapshot: RecorderSnapshot = { state: "idle", durationMs: 0, level: 0, levels: [] };
  const store = createStore(snapshot);
  let heard: number[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;

  const recorder = () => (native ??= audioNatives().recorder());
  const set = (next: Partial<RecorderSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    store.setState(() => snapshot);
  };
  const fail = (error: unknown) => {
    events.onError?.(error);
  };
  const stopPolling = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  /**
   * Each `start()` takes a number; anything that ends it (a cancel, the timeout, dispose) moves the
   * number on, so a native start that resolves late finds itself stale and turns the microphone off.
   */
  let attempt = 0;
  /** The previous attempt's native start, settled (and cancelled when stale) before the next one starts. */
  let settling: Promise<unknown> = Promise.resolve();
  const clear = () => {
    attempt++;
    stopPolling();
    heard = [];
    set({ state: "idle", durationMs: 0, level: 0, levels: [] });
  };

  const tick = () => {
    const r = recorder();
    const nativeState = r.state();
    if (nativeState === "interrupted" && snapshot.state === "recording") {
      set({ state: "interrupted", level: 0 });
      events.onInterrupt?.();
      return;
    }
    if (snapshot.state !== "recording") return;
    const durationMs = r.durationMs();
    const level = r.level();
    heard.push(level);
    const levels = [...snapshot.levels, level];
    if (levels.length > liveBars) levels.splice(0, levels.length - liveBars);
    set({ durationMs, level, levels });
    events.onLevel?.(level, snapshot);
    if (durationMs >= maxDurationMs) void api.stop().catch(fail);
  };

  const finish = async (): Promise<VoiceRecording | undefined> => {
    if (snapshot.state === "starting") {
      // Let go before the microphone was live (or while its prompt was up): nothing to keep.
      clear();
      events.onCancel?.("tooShort");
      return undefined;
    }
    if (snapshot.state === "idle" || snapshot.state === "stopping") return undefined;
    const token = attempt;
    const waveform = downsample(heard, waveformBars);
    stopPolling();
    set({ state: "stopping" });
    const durationMs = recorder().durationMs();
    if (durationMs < minDurationMs) {
      recorder().cancel();
      clear();
      events.onCancel?.("tooShort");
      return undefined;
    }
    try {
      const r = recorder();
      const file = await r.stop();
      if (attempt !== token) {
        r.discard(file.uri);
        return undefined;
      }
      const recording: VoiceRecording = { ...file, waveform };
      clear();
      events.onStop?.(recording);
      return recording;
    } catch (error) {
      if (attempt !== token) return undefined;
      clear();
      fail(error);
      throw error;
    }
  };

  const api: VoiceRecorder = {
    async start() {
      if (snapshot.state !== "idle") return;
      set({ state: "starting" });
      const token = ++attempt;
      const live = () => attempt === token;
      try {
        if (!(await requestPermission())) {
          throw new Error("flyck: the microphone permission was not given.");
        }
        // An earlier attempt's native start may still be running: let it finish (and be cancelled).
        await settling;
        // A cancel while the prompt was up wins.
        if (!live()) return;
        const r = recorder();
        const started = r.start({ sampleRate, bitRate, channels });
        // However this attempt ends, a native start that succeeds after it was abandoned (cancel,
        // timeout, dispose) leaves the microphone on: turn it off.
        settling = started.then(
          () => {
            if (!live()) r.cancel();
          },
          () => undefined,
        );
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const uri = await Promise.race([
          started,
          new Promise<never>((_, reject) => {
            timeout = setTimeout(
              () => reject(new Error("flyck: the microphone did not start. Is an input device available?")),
              startTimeoutMs,
            );
          }),
        ]).finally(() => clearTimeout(timeout));
        if (!live()) return;
        heard = [];
        set({ state: "recording", durationMs: 0, level: 0, levels: [] });
        timer = setInterval(tick, tickMs);
        events.onStart?.({ uri });
      } catch (error) {
        // A newer attempt owns the state now; this one's failure is not its business.
        if (!live()) return;
        clear();
        fail(error);
        throw error;
      }
    },
    pause() {
      if (snapshot.state !== "recording") return;
      recorder().pause();
      set({ state: "paused", level: 0 });
      events.onPause?.();
    },
    resume() {
      if (snapshot.state !== "paused" && snapshot.state !== "interrupted") return;
      try {
        recorder().resume();
      } catch (error) {
        fail(error);
        return;
      }
      set({ state: "recording" });
      events.onResume?.();
    },
    stop: finish,
    cancel() {
      if (snapshot.state === "idle") return;
      if (snapshot.state !== "starting") recorder().cancel();
      clear();
      events.onCancel?.("user");
    },
    async send() {
      const recording = await finish();
      if (recording === undefined) return undefined;
      let verdict: VoiceRecording | false | void;
      try {
        verdict = await events.onBeforeSend?.(recording);
      } catch (error) {
        fail(error);
        return undefined;
      }
      if (verdict === false) {
        recorder().discard(recording.uri);
        events.onCancel?.("vetoed");
        return undefined;
      }
      const sent = verdict ?? recording;
      events.onSend?.(sent);
      return sent;
    },
    discard(uri) {
      recorder().discard(uri);
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      const subscription = store.subscribe(() => listener());
      const stop = () => {
        subscription.unsubscribe();
        subscriptions.delete(stop);
      };
      subscriptions.add(stop);
      return stop;
    },
    store,
    setEvents(next) {
      events = next;
    },
    dispose() {
      // Whatever JS thinks, the native recorder may be live (a start in flight resolves into a
      // cancel through `settling`); cancel it whenever one was created.
      try {
        native?.cancel();
      } catch (error) {
        fail(error);
      }
      clear();
      for (const stop of subscriptions) stop();
    },
  };
  return api;
}
