import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const permission = { status: "granted" as string };
vi.mock("@flyck/permissions", () => ({
  isAllowed: (status: string) => status === "granted" || status === "limited",
  permissions: { request: async () => permission.status },
}));

import {
  createHoldTracker,
  createVoicePlayer,
  createVoiceRecorder,
  downsample,
  formatDuration,
  positionAt,
  setAudioNatives,
  voiceNoteProgress,
  type NativeBackgroundSupport,
  type NativePlayerState,
  type NativeRecorderState,
  type RemoteCommand,
} from "../audio/src/index";

/** A recorder that records whatever the test says it hears. */
function fakeRecorder() {
  const fake = {
    current: "idle" as NativeRecorderState,
    state: () => fake.current,
    duration: 0,
    nextLevel: 0.5,
    files: new Set<string>(),
    discarded: [] as string[],
    calls: [] as string[],
    async start() {
      fake.calls.push("start");
      fake.current = "recording";
      fake.duration = 0;
      fake.files.add("file:///cache/voice.m4a");
      return "file:///cache/voice.m4a";
    },
    pause() {
      fake.calls.push("pause");
      fake.current = "paused";
    },
    resume() {
      fake.calls.push("resume");
      fake.current = "recording";
    },
    async stop() {
      fake.calls.push("stop");
      fake.current = "idle";
      return { uri: "file:///cache/voice.m4a", durationMs: fake.duration, size: 4096, mimeType: "audio/mp4" };
    },
    cancel() {
      fake.calls.push("cancel");
      fake.current = "idle";
      fake.files.clear();
    },
    discard(uri: string) {
      fake.discarded.push(uri);
      fake.files.delete(uri);
    },
    durationMs: () => fake.duration,
    level: () => fake.nextLevel,
    interruptions: () => 0,
  };
  return fake;
}

function fakePlayer(lengthMs = 3000) {
  const fake = {
    current: "idle" as NativePlayerState,
    state: () => fake.current,
    position: 0,
    async load() {
      fake.current = "paused";
      return lengthMs;
    },
    play() {
      fake.current = "playing";
    },
    pause() {
      fake.current = "paused";
    },
    seek(ms: number) {
      fake.position = ms;
    },
    unload() {
      fake.current = "idle";
    },
    positionMs: () => fake.position,
    durationMs: () => lengthMs,
  };
  return fake;
}

let rec: ReturnType<typeof fakeRecorder>;

beforeEach(() => {
  vi.useFakeTimers();
  permission.status = "granted";
  rec = fakeRecorder();
  setAudioNatives({ recorder: () => rec as never, player: () => fakePlayer() as never });
});

afterEach(() => {
  vi.useRealTimers();
  setAudioNatives();
});

/** Lets the recorder poll for `ms` of recorded time. */
function record(ms: number, level = 0.5) {
  rec.nextLevel = level;
  for (let t = 0; t < ms; t += 50) {
    rec.duration += 50;
    vi.advanceTimersByTime(50);
  }
}

describe("createVoiceRecorder", () => {
  it("records, reports levels and stops with a waveform", async () => {
    const events: string[] = [];
    const recorder = createVoiceRecorder({
      waveformBars: 4,
      onStart: () => events.push("start"),
      onLevel: () => events.push("level"),
      onStop: (r) => events.push(`stop ${r.durationMs} ${r.waveform.length}`),
    });
    await recorder.start();
    expect(recorder.getSnapshot().state).toBe("recording");
    record(1000);
    expect(recorder.getSnapshot().durationMs).toBe(1000);
    expect(recorder.getSnapshot().levels.length).toBe(20);
    const recording = await recorder.stop();
    expect(recording).toMatchObject({
      uri: "file:///cache/voice.m4a",
      durationMs: 1000,
      waveform: [0.5, 0.5, 0.5, 0.5],
    });
    expect(events[0]).toBe("start");
    expect(events.filter((e) => e === "level")).toHaveLength(20);
    expect(events.at(-1)).toBe("stop 1000 4");
    expect(recorder.getSnapshot().state).toBe("idle");
  });

  it("pauses and resumes, firing its hooks", async () => {
    const events: string[] = [];
    const recorder = createVoiceRecorder({
      onPause: () => events.push("pause"),
      onResume: () => events.push("resume"),
    });
    await recorder.start();
    recorder.pause();
    expect(recorder.getSnapshot().state).toBe("paused");
    recorder.resume();
    expect(recorder.getSnapshot().state).toBe("recording");
    expect(events).toEqual(["pause", "resume"]);
    expect(rec.calls).toEqual(["start", "pause", "resume"]);
  });

  it("reports a system interruption and resumes after it", async () => {
    const onInterrupt = vi.fn();
    const recorder = createVoiceRecorder({ onInterrupt });
    await recorder.start();
    rec.current = "interrupted";
    vi.advanceTimersByTime(60);
    expect(onInterrupt).toHaveBeenCalledOnce();
    expect(recorder.getSnapshot().state).toBe("interrupted");
    recorder.resume();
    expect(recorder.getSnapshot().state).toBe("recording");
  });

  it("backs its snapshot by a store and stops every subscriber on dispose", async () => {
    const recorder = createVoiceRecorder();
    const heard = vi.fn();
    recorder.subscribe(heard);
    const states: string[] = [];
    const subscription = recorder.store.subscribe((snapshot) => states.push(snapshot.state));
    await recorder.start();
    expect(recorder.store.get()).toBe(recorder.getSnapshot());
    recorder.dispose();
    const calls = heard.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    expect(states.at(-1)).toBe("idle");
    subscription.unsubscribe();
  });

  it("cancels, deleting the file", async () => {
    const onCancel = vi.fn();
    const recorder = createVoiceRecorder({ onCancel });
    await recorder.start();
    record(800);
    recorder.cancel();
    expect(onCancel).toHaveBeenCalledWith("user");
    expect(rec.files.size).toBe(0);
  });

  it("discards a cancelled send when its native stop finishes late", async () => {
    let finishStop!: (file: Awaited<ReturnType<typeof rec.stop>>) => void;
    rec.stop = () => new Promise((resolve) => (finishStop = resolve));
    const events: string[] = [];
    const recorder = createVoiceRecorder({
      onCancel: () => events.push("cancel"),
      onStop: () => events.push("stop"),
      onSend: () => events.push("send"),
    });
    await recorder.start();
    record(1000);
    const sending = recorder.send();
    recorder.cancel();
    // Native finishes writing after cancel has already removed the original file.
    rec.files.add("file:///cache/finished.m4a");
    finishStop({ uri: "file:///cache/finished.m4a", durationMs: 1000, size: 4096, mimeType: "audio/mp4" });
    expect(await sending).toBeUndefined();
    expect(events).toEqual(["cancel"]);
    expect(rec.files.size).toBe(0);
    expect(rec.discarded).toEqual(["file:///cache/finished.m4a"]);
  });

  it.each(["resolves", "rejects"] as const)("keeps a new recording live when an old stop %s", async (outcome) => {
    let finishStop!: () => void;
    rec.stop = () =>
      new Promise((resolve, reject) => {
        finishStop = () =>
          outcome === "rejects"
            ? reject(new Error("Old stop failed"))
            : resolve({ uri: "file:///cache/old.m4a", durationMs: 1000, size: 4096, mimeType: "audio/mp4" });
      });
    const onError = vi.fn();
    const onStop = vi.fn();
    const recorder = createVoiceRecorder({ onError, onStop });
    await recorder.start();
    record(1000);
    const stopped = recorder.stop();
    recorder.cancel();
    await recorder.start();
    finishStop();
    expect(await stopped).toBeUndefined();
    expect(recorder.getSnapshot().state).toBe("recording");
    expect(rec.current).toBe("recording");
    expect(onError).not.toHaveBeenCalled();
    expect(onStop).not.toHaveBeenCalled();
    recorder.cancel();
    expect(rec.current).toBe("idle");
  });

  it("cancels a recording shorter than the minimum instead of keeping it", async () => {
    const onCancel = vi.fn();
    const recorder = createVoiceRecorder({ onCancel, minDurationMs: 500 });
    await recorder.start();
    record(200);
    expect(await recorder.send()).toBeUndefined();
    expect(onCancel).toHaveBeenCalledWith("tooShort");
    expect(rec.calls).not.toContain("stop");
  });

  it("lets onBeforeSend veto a send, deleting the file", async () => {
    const onSend = vi.fn();
    const onCancel = vi.fn();
    const recorder = createVoiceRecorder({ onBeforeSend: () => false, onSend, onCancel });
    await recorder.start();
    record(1000);
    expect(await recorder.send()).toBeUndefined();
    expect(onSend).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledWith("vetoed");
    expect(rec.discarded).toEqual(["file:///cache/voice.m4a"]);
  });

  it("lets onBeforeSend transform what is sent", async () => {
    const onSend = vi.fn();
    const recorder = createVoiceRecorder({
      onBeforeSend: async (r) => ({ ...r, uri: "file:///docs/kept.m4a" }),
      onSend,
    });
    await recorder.start();
    record(1000);
    const sent = await recorder.send();
    expect(sent?.uri).toBe("file:///docs/kept.m4a");
    expect(onSend).toHaveBeenCalledWith(sent);
  });

  it("asks for the microphone through @flyck/permissions and stops when refused", async () => {
    permission.status = "blocked";
    const onError = vi.fn();
    const recorder = createVoiceRecorder({ onError });
    await expect(recorder.start()).rejects.toThrow("microphone permission");
    expect(onError).toHaveBeenCalledOnce();
    expect(rec.calls).toEqual([]);
    expect(recorder.getSnapshot().state).toBe("idle");
  });

  it("treats letting go before the microphone is live as too short", async () => {
    let allow!: (ok: boolean) => void;
    const onCancel = vi.fn();
    const recorder = createVoiceRecorder({ onCancel, requestPermission: () => new Promise((r) => (allow = r)) });
    const started = recorder.start();
    expect(await recorder.send()).toBeUndefined();
    allow(true);
    await started;
    expect(onCancel).toHaveBeenCalledWith("tooShort");
    expect(rec.calls).toEqual([]);
  });

  it("turns the microphone off when a native start resolves after the timeout, and starts again", async () => {
    const onError = vi.fn();
    let resolveStart!: () => void;
    const start = rec.start.bind(rec);
    rec.start = () =>
      new Promise<string>((resolve) => {
        resolveStart = () => void start().then(resolve);
      });
    const recorder = createVoiceRecorder({ onError, startTimeoutMs: 1000 });
    const first = recorder.start();
    const failed = expect(first).rejects.toThrow(/did not start/);
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
    expect(recorder.getSnapshot().state).toBe("idle");
    // The native start finishes late: the recorder must not stay live behind an idle JS state.
    resolveStart();
    await vi.advanceTimersByTimeAsync(0);
    expect(rec.calls).toEqual(["start", "cancel"]);
    expect(rec.current).toBe("idle");
    rec.start = start;
    await recorder.start();
    expect(recorder.getSnapshot().state).toBe("recording");
  });

  it("lets a cancelled start finish and turn off before the next start, on a quick double tap", async () => {
    const pending: (() => void)[] = [];
    const start = rec.start.bind(rec);
    rec.start = () => new Promise<string>((resolve) => pending.push(() => void start().then(resolve)));
    const recorder = createVoiceRecorder();
    const first = recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    recorder.cancel();
    const second = recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    // The second start waits for the first native start instead of racing it.
    expect(pending).toHaveLength(1);
    pending[0]!();
    await first;
    await vi.advanceTimersByTimeAsync(0);
    expect(pending).toHaveLength(2);
    pending[1]!();
    await second;
    expect(rec.calls).toEqual(["start", "cancel", "start"]);
    expect(recorder.getSnapshot().state).toBe("recording");
    expect(rec.current).toBe("recording");
  });

  it("cancels the native recorder on dispose, even while starting", async () => {
    let resolveStart!: () => void;
    const start = rec.start.bind(rec);
    rec.start = () => new Promise<string>((resolve) => (resolveStart = () => void start().then(resolve)));
    const recorder = createVoiceRecorder();
    const started = recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    recorder.dispose();
    expect(rec.calls).toEqual(["cancel"]);
    resolveStart();
    await started;
    await vi.advanceTimersByTimeAsync(0);
    expect(rec.calls).toEqual(["cancel", "start", "cancel"]);
    expect(rec.current).toBe("idle");
  });

  it("stops itself at the longest length", async () => {
    const onStop = vi.fn();
    const recorder = createVoiceRecorder({ onStop, maxDurationMs: 1000 });
    await recorder.start();
    record(1100);
    await vi.runAllTimersAsync();
    expect(onStop).toHaveBeenCalledOnce();
  });
});

describe("createVoicePlayer", () => {
  it("plays with progress, seeks and ends", async () => {
    const native = fakePlayer(2000);
    setAudioNatives({ player: () => native as never });
    const progress: number[] = [];
    const onEnd = vi.fn();
    const player = createVoicePlayer("file:///a.m4a", {
      onPlaybackProgress: (ms) => progress.push(ms),
      onEnd,
    });
    await player.play();
    expect(player.getSnapshot()).toMatchObject({ state: "playing", durationMs: 2000 });
    native.position = 500;
    vi.advanceTimersByTime(50);
    expect(player.getSnapshot().progress).toBe(0.25);
    await player.seekToFraction(0.5);
    expect(native.position).toBe(1000);
    native.current = "ended";
    vi.advanceTimersByTime(50);
    expect(onEnd).toHaveBeenCalledOnce();
    expect(player.getSnapshot()).toMatchObject({ state: "ended", progress: 1 });
    expect(progress).toEqual([500, 1000, 2000]);
  });

  it.each(["play", "seek", "seekToFraction"] as const)(
    "ignores a stale %s after dispose and a new load",
    async (operation) => {
      const first = fakePlayer(2000);
      const second = fakePlayer(4000);
      let finishFirst!: (duration: number) => void;
      let finishSecond!: (duration: number) => void;
      first.load = () => new Promise((resolve) => (finishFirst = resolve));
      second.load = () => new Promise((resolve) => (finishSecond = resolve));
      const play = vi.spyOn(second, "play");
      const seek = vi.spyOn(second, "seek");
      const natives = [first, second];
      setAudioNatives({ player: () => natives.shift()! as never });
      const player = createVoicePlayer("file:///a.m4a");
      const pending =
        operation === "play" ? player.play() : operation === "seek" ? player.seek(1000) : player.seekToFraction(0.5);
      player.dispose();
      const loaded = player.load();
      finishFirst(2000);
      await vi.advanceTimersByTimeAsync(0);
      expect(player.getSnapshot().state).toBe("loading");
      expect(play).not.toHaveBeenCalled();
      expect(seek).not.toHaveBeenCalled();
      finishSecond(4000);
      await loaded;
      await pending;
      expect(player.getSnapshot()).toMatchObject({ state: "paused", positionMs: 0, durationMs: 4000 });
      expect(play).not.toHaveBeenCalled();
      expect(seek).not.toHaveBeenCalled();
      player.dispose();
    },
  );

  it("pauses another player when one starts", async () => {
    const a = createVoicePlayer("file:///a.m4a");
    const b = createVoicePlayer("file:///b.m4a");
    await a.play();
    await b.play();
    expect(a.getSnapshot().state).toBe("paused");
    expect(b.getSnapshot().state).toBe("playing");
  });

  it("does not play a replacement load started by the other player's pause callback", async () => {
    const replacement = fakePlayer(4000);
    let finishLoad!: (duration: number) => void;
    replacement.load = () => new Promise((resolve) => (finishLoad = resolve));
    const natives = [fakePlayer(), fakePlayer(), replacement];
    setAudioNatives({ player: () => natives.shift()! as never });
    const b = createVoicePlayer("file:///b.m4a");
    let loaded!: Promise<void>;
    const a = createVoicePlayer("file:///a.m4a", {
      onPause: () => {
        b.dispose();
        loaded = b.load();
      },
    });
    await a.play();
    try {
      await b.play();
      expect(replacement.state()).toBe("idle");
      expect(b.getSnapshot().state).toBe("loading");
    } finally {
      finishLoad(4000);
      await loaded;
      a.dispose();
      b.dispose();
    }
  });

  it("plays nothing and unloads the native player when disposed while loading", async () => {
    const native = fakePlayer(2000);
    let finishLoad!: () => void;
    const unload = vi.spyOn(native, "unload");
    const play = vi.spyOn(native, "play");
    Object.assign(native, {
      load: () => new Promise<number>((resolve) => (finishLoad = () => resolve(2000))),
    });
    setAudioNatives({ player: () => native as never });
    const player = createVoicePlayer("file:///a.m4a");
    const playing = player.play();
    await vi.advanceTimersByTimeAsync(0);
    player.dispose();
    finishLoad();
    await expect(playing).resolves.toBeUndefined();
    expect(play).not.toHaveBeenCalled();
    expect(unload).toHaveBeenCalled();
    expect(unload.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(player.getSnapshot().state).toBe("idle");
  });

  it("shows a known length before loading", () => {
    expect(createVoicePlayer("file:///a.m4a", {}, 4200).getSnapshot().durationMs).toBe(4200);
  });
});

/** A native player with background playback, reporting `support` and recording what it is told. */
function backgroundPlayer(support: NativeBackgroundSupport = "available") {
  const fake = Object.assign(fakePlayer(60_000), {
    support,
    enabled: [] as unknown[],
    disabled: 0,
    onRemoteCommand: undefined as ((command: RemoteCommand, positionMs: number) => void) | undefined,
    backgroundSupport: () => fake.support,
    enableBackground(nowPlaying: unknown, skipIntervalMs: number) {
      fake.enabled.push([nowPlaying, skipIntervalMs]);
      return fake.support;
    },
    disableBackground() {
      fake.disabled += 1;
    },
  });
  return fake;
}

describe("background playback", () => {
  it("stays off unless asked for, and never touches the native background API", async () => {
    const native = backgroundPlayer();
    setAudioNatives({ player: () => native as never });
    const player = createVoicePlayer("file:///a.m4a");
    await player.play();
    expect(player.getSnapshot().background).toBe("off");
    expect(native.enabled).toEqual([]);
  });

  it("opts in once the file opens, with the now-playing details and skip interval", async () => {
    const native = backgroundPlayer();
    setAudioNatives({ player: () => native as never });
    const player = createVoicePlayer("file:///a.m4a", {
      backgroundPlayback: { title: "Episode 4", artist: "Flyck", skipIntervalMs: 30_000 },
    });
    expect(player.getSnapshot().background).toBe("off");
    await player.load();
    expect(native.enabled).toEqual([[{ title: "Episode 4", artist: "Flyck", album: "" }, 30_000]]);
    expect(player.getSnapshot().background).toBe("active");
  });

  it("reports a host without the native wiring, or an OS without support, and plays as before", async () => {
    for (const support of ["notConfigured", "unsupported"] as const) {
      const native = backgroundPlayer(support);
      setAudioNatives({ player: () => native as never });
      const player = createVoicePlayer("file:///a.m4a", { backgroundPlayback: {} });
      await player.play();
      expect(player.getSnapshot()).toMatchObject({ state: "playing", background: support });
      player.dispose();
    }
  });

  it("follows system controls the native player applied, firing the usual hooks", async () => {
    const native = backgroundPlayer();
    setAudioNatives({ player: () => native as never });
    const events: string[] = [];
    const player = createVoicePlayer("file:///a.m4a", {
      backgroundPlayback: { title: "Note" },
      onPlay: () => events.push("play"),
      onPause: () => events.push("pause"),
      onPlaybackProgress: (ms) => events.push(`progress:${ms}`),
      onRemoteCommand: (command, ms) => events.push(`remote:${command}:${ms}`),
    });
    await player.play();
    native.current = "paused";
    native.onRemoteCommand!("pause", 1200);
    expect(player.getSnapshot()).toMatchObject({ state: "paused", positionMs: 1200 });
    native.onRemoteCommand!("skipForward", 16_200);
    expect(player.getSnapshot()).toMatchObject({ state: "paused", positionMs: 16_200 });
    native.current = "playing";
    native.position = 16_200;
    native.onRemoteCommand!("play", 16_200);
    expect(player.getSnapshot().state).toBe("playing");
    native.position = 16_700;
    vi.advanceTimersByTime(50);
    expect(player.getSnapshot().positionMs).toBe(16_700);
    expect(events).toEqual([
      "play",
      "pause",
      "remote:pause:1200",
      "progress:16200",
      "remote:skipForward:16200",
      "play",
      "remote:play:16200",
      "progress:16700",
    ]);
  });

  it("pauses another exclusive player when a system control resumes this one", async () => {
    const native = backgroundPlayer();
    setAudioNatives({ player: () => native as never });
    const background = createVoicePlayer("file:///a.m4a", { backgroundPlayback: {} });
    await background.load();
    setAudioNatives({ player: () => fakePlayer() as never });
    const other = createVoicePlayer("file:///b.m4a");
    await other.play();
    native.onRemoteCommand!("play", 0);
    expect(other.getSnapshot().state).toBe("paused");
    expect(background.getSnapshot().state).toBe("playing");
  });

  it("updates, turns off and turns on again from setBackgroundPlayback, before and after loading", async () => {
    const native = backgroundPlayer();
    setAudioNatives({ player: () => native as never });
    const player = createVoicePlayer("file:///a.m4a");
    expect(player.setBackgroundPlayback({ title: "Later" })).toBe("off");
    expect(native.enabled).toEqual([]);
    await player.load();
    expect(player.getSnapshot().background).toBe("active");
    expect(player.setBackgroundPlayback({ title: "Renamed" })).toBe("active");
    expect(native.enabled.at(-1)).toEqual([{ title: "Renamed", artist: "", album: "" }, 15_000]);
    expect(player.setBackgroundPlayback(false)).toBe("off");
    expect(native.disabled).toBe(1);
    expect(player.setBackgroundPlayback(false)).toBe("off");
    expect(native.disabled).toBe(1);
  });

  it("drops system controls on dispose and ignores late commands from the old native player", async () => {
    const native = backgroundPlayer();
    const unload = vi.spyOn(native, "unload");
    setAudioNatives({ player: () => native as never });
    const onPlay = vi.fn();
    const player = createVoicePlayer("file:///a.m4a", { backgroundPlayback: {}, onPlay });
    await player.load();
    const late = native.onRemoteCommand!;
    player.dispose();
    expect(unload).toHaveBeenCalled();
    expect(native.onRemoteCommand).toBeUndefined();
    late("play", 0);
    expect(onPlay).not.toHaveBeenCalled();
    expect(player.getSnapshot()).toMatchObject({ state: "idle", background: "off" });
  });
});

describe("createHoldTracker", () => {
  it("starts, slides, and sends on release", () => {
    const hold = createHoldTracker({ cancelDistance: 100, lockDistance: 80 });
    expect(hold.update("began", 0, 0)).toEqual({ type: "start" });
    expect(hold.update("moved", -50, -20)).toEqual({ type: "slide", cancel: 0.5, lock: 0.25 });
    expect(hold.update("ended", -50, -20)).toEqual({ type: "send" });
  });

  it("cancels past the cancel distance, toward the leading edge", () => {
    const hold = createHoldTracker({ cancelDistance: 100 });
    hold.update("began", 0, 0);
    expect(hold.update("moved", 120, 0)).toMatchObject({ type: "slide", cancel: 0 });
    expect(hold.update("moved", -101, 0)).toEqual({ type: "cancel" });
    expect(hold.update("ended", -101, 0)).toBeUndefined();
    const rtl = createHoldTracker({ cancelDistance: 100, rtl: true });
    rtl.update("began", 0, 0);
    expect(rtl.update("moved", 101, 0)).toEqual({ type: "cancel" });
  });

  it("locks past the lock distance, and a release then does nothing", () => {
    const hold = createHoldTracker({ lockDistance: 80 });
    hold.update("began", 0, 0);
    expect(hold.update("moved", 0, -81)).toEqual({ type: "lock" });
    expect(hold.locked).toBe(true);
    expect(hold.update("ended", 0, -81)).toBeUndefined();
  });

  it("cancels when the system takes the touch", () => {
    const hold = createHoldTracker();
    hold.update("began", 0, 0);
    expect(hold.update("cancelled", 0, 0)).toEqual({ type: "cancel" });
  });
});

describe("waveform helpers", () => {
  it("downsamples to peaks", () => {
    expect(downsample([0.1, 0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3]);
    expect(downsample([0.4], 3)).toEqual([0.4, 0.4, 0.4]);
    expect(downsample([], 2)).toEqual([0, 0]);
  });

  it("formats durations and maps touches", () => {
    expect(formatDuration(2400)).toBe("0:02");
    expect(formatDuration(754_000)).toBe("12:34");
    expect(positionAt(50, 200, 4000)).toBe(1000);
    expect(positionAt(-10, 200, 4000)).toBe(0);
    expect(positionAt(400, 200, 4000)).toBe(4000);
  });

  it("rounds a length to the nearest second, as a voice message's stored length is", () => {
    expect(formatDuration(3950, "round")).toBe("0:04");
    expect(formatDuration(3950)).toBe("0:03");
  });

  it("shows a finished voice note's full length with the knob back at the start", () => {
    // A 0:04 note whose file is 3.95 s long, played to the end.
    expect(voiceNoteProgress({ state: "ended", positionMs: 3950, durationMs: 3950, progress: 1 })).toEqual({
      time: "0:04",
      progress: 0,
    });
    expect(voiceNoteProgress({ state: "idle", positionMs: 0, durationMs: 4000, progress: 0 })).toEqual({
      time: "0:04",
      progress: 0,
    });
    expect(voiceNoteProgress({ state: "playing", positionMs: 2600, durationMs: 3950, progress: 0.66 })).toEqual({
      time: "0:02",
      progress: 0.66,
    });
  });
});
