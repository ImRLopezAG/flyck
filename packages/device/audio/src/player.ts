import { createStore, type Readable } from "@tanstack/store";
import { audioNatives } from "./native";
import type { AudioPlayer, NativeRemoteCommand } from "./specs/Audio.nitro";

/** What a player is doing. `interrupted` is a pause the system made, such as for a call. */
export type PlayerState = "idle" | "loading" | "paused" | "playing" | "ended" | "interrupted";

/**
 * Background playback for a player: `off` when not asked for (or before the file opens), `active`
 * with the system controls up, `notConfigured` when the native project lacks the wiring
 * `flyck setup` writes for `"audio": { "backgroundPlayback": true }`, and `unsupported` when the OS
 * can't. Anything but `active` plays as before: it stops with the app.
 */
export type BackgroundStatus = "off" | "active" | "notConfigured" | "unsupported";

/** A system control: lock screen, Control Center, media notification, headset or car. */
export type RemoteCommand = NativeRemoteCommand;

/** What the system controls show while the player plays in the background. */
export interface BackgroundPlaybackOptions {
  title?: string;
  artist?: string;
  album?: string;
  /** How far the skip controls move, in milliseconds. Defaults to 15000. */
  skipIntervalMs?: number;
}

export interface PlayerSnapshot {
  state: PlayerState;
  positionMs: number;
  durationMs: number;
  /** `positionMs / durationMs`, from 0 to 1. */
  progress: number;
  background: BackgroundStatus;
}

/** Hooks into playback, so a custom bubble can follow it. Each one is optional. */
export interface VoicePlayerEvents {
  /** The file is open; its duration is known. */
  onLoad?(durationMs: number): void;
  onPlay?(): void;
  onPause?(): void;
  /** The position moved, about every `tickMs` while playing, and after each seek. */
  onPlaybackProgress?(positionMs: number, durationMs: number): void;
  /** Played to the end. Playing again starts over. */
  onEnd?(): void;
  /** The system paused playback, such as for a phone call. */
  onInterrupt?(): void;
  /**
   * The user pressed a system control. The player already applied it and called `onPlay`,
   * `onPause` or `onPlaybackProgress`; this says where it came from.
   */
  onRemoteCommand?(command: RemoteCommand, positionMs: number): void;
  onError?(error: unknown): void;
}

export interface VoicePlayerOptions extends VoicePlayerEvents {
  /** How often the position is read while playing, in milliseconds. Defaults to 50. */
  tickMs?: number;
  /**
   * Pause any other voice player when this one plays, as a messenger does. Defaults to true.
   */
  exclusive?: boolean;
  /**
   * Keep playing when the app leaves the foreground, with lock screen and notification controls.
   * Off by default. It needs the `@flyck/device/plugin` option `"audio": { "backgroundPlayback": true }`
   * and a native rebuild; without them `background` reads `notConfigured` and playback stops with
   * the app, as before.
   */
  backgroundPlayback?: BackgroundPlaybackOptions;
}

export interface VoicePlayer {
  /** The file's URL. */
  readonly uri: string;
  /** Opens the file; `play()` does this on its own when needed. */
  load(): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  toggle(): Promise<void>;
  /** Moves to a position in milliseconds; playing goes on from there. */
  seek(positionMs: number): Promise<void>;
  /** Moves to a fraction of the way through, from 0 to 1. */
  seekToFraction(fraction: number): Promise<void>;
  getSnapshot: () => PlayerSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** The snapshot as a `@tanstack/store` store, for `useSelector` from `flyck/store`. */
  readonly store: Readable<PlayerSnapshot>;
  setEvents(events: VoicePlayerEvents): void;
  /**
   * Turns background playback on, updates what the system controls show, or turns it off with
   * `false`. Before the file opens it applies once it does. Returns the new `background` status.
   */
  setBackgroundPlayback(options: BackgroundPlaybackOptions | false): BackgroundStatus;
  /** Stops and closes the file, and takes any system controls down. */
  dispose(): void;
}

/** The player playing now, paused when another exclusive one starts. */
let playing: VoicePlayer | undefined;

/**
 * A headless player for one file. It draws nothing; `knownDurationMs`, such as a voice note's
 * stored length, shows before the file is opened.
 */
export function createVoicePlayer(uri: string, options: VoicePlayerOptions = {}, knownDurationMs = 0): VoicePlayer {
  const { tickMs = 50, exclusive = true } = options;
  let events: VoicePlayerEvents = options;
  let backgroundOptions = options.backgroundPlayback;
  let native: AudioPlayer | undefined;
  let loading: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const subscriptions = new Set<() => void>();
  let snapshot: PlayerSnapshot = {
    state: "idle",
    positionMs: 0,
    durationMs: knownDurationMs,
    progress: 0,
    background: "off",
  };
  const store = createStore(snapshot);

  const set = (next: Partial<PlayerSnapshot>) => {
    const merged = { ...snapshot, ...next };
    merged.progress = merged.durationMs > 0 ? Math.min(1, merged.positionMs / merged.durationMs) : 0;
    snapshot = merged;
    store.setState(() => snapshot);
  };
  const fail = (error: unknown) => events.onError?.(error);
  const stopPolling = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const tick = () => {
    if (native === undefined) return;
    const state = native.state();
    const positionMs = native.positionMs();
    if (state === "ended") {
      stopPolling();
      set({ state: "ended", positionMs: snapshot.durationMs });
      events.onPlaybackProgress?.(snapshot.durationMs, snapshot.durationMs);
      events.onEnd?.();
      if (playing === api) playing = undefined;
      return;
    }
    if (state === "interrupted") {
      stopPolling();
      set({ state: "interrupted", positionMs });
      events.onInterrupt?.();
      return;
    }
    set({ positionMs });
    events.onPlaybackProgress?.(positionMs, snapshot.durationMs);
  };

  const startPlaying = (positionMs: number) => {
    if (exclusive && playing !== undefined && playing !== api) playing.pause();
    playing = api;
    set({ state: "playing", positionMs });
    stopPolling();
    timer = setInterval(tick, tickMs);
    events.onPlay?.();
  };
  const stopPlaying = (positionMs: number) => {
    stopPolling();
    set({ state: "paused", positionMs });
    if (playing === api) playing = undefined;
    events.onPause?.();
  };

  /** Turns the native player's background playback on, updates it or turns it off. */
  const applyBackground = (player: AudioPlayer) => {
    if (backgroundOptions === undefined) {
      if (snapshot.background === "active") player.disableBackground();
      set({ background: "off" });
      return;
    }
    const { title = "", artist = "", album = "", skipIntervalMs = 15_000 } = backgroundOptions;
    const support = player.enableBackground({ title, artist, album }, skipIntervalMs);
    set({ background: support === "available" ? "active" : support });
  };

  /** Follows a system control the native player already applied. */
  const remote = (player: AudioPlayer, command: RemoteCommand, positionMs: number) => {
    if (native !== player) return;
    if (command === "play") startPlaying(positionMs);
    else if (command === "pause") stopPlaying(positionMs);
    else {
      set({ positionMs, ...(snapshot.state === "ended" ? { state: "paused" as const } : {}) });
      events.onPlaybackProgress?.(positionMs, snapshot.durationMs);
    }
    events.onRemoteCommand?.(command, positionMs);
  };

  const api: VoicePlayer = {
    uri,
    load() {
      loading ??= (async () => {
        set({ state: "loading" });
        const player = audioNatives().player();
        native = player;
        player.onRemoteCommand = (command, positionMs) => remote(player, command, positionMs);
        // dispose() during the load replaces `native`; this load is then stale.
        const stale = () => native !== player;
        try {
          const durationMs = await player.load(uri);
          if (stale()) {
            player.unload();
            return;
          }
          set({ state: "paused", durationMs, positionMs: 0 });
          if (backgroundOptions !== undefined) applyBackground(player);
          events.onLoad?.(durationMs);
        } catch (error) {
          if (stale()) return;
          native = undefined;
          loading = undefined;
          set({ state: "idle" });
          fail(error);
          throw error;
        }
      })();
      return loading;
    },
    async play() {
      const pending = api.load();
      await pending;
      if (pending !== loading) return;
      // Disposed while loading: there is nothing to play.
      if (native === undefined || snapshot.state === "idle") return;
      if (exclusive && playing !== undefined && playing !== api) playing.pause();
      // The other player's pause callback can dispose or reload this player.
      if (pending !== loading) return;
      native!.play();
      startPlaying(snapshot.state === "ended" ? 0 : snapshot.positionMs);
    },
    pause() {
      if (snapshot.state !== "playing") return;
      native?.pause();
      stopPlaying(native?.positionMs() ?? snapshot.positionMs);
    },
    toggle() {
      if (snapshot.state === "playing") {
        api.pause();
        return Promise.resolve();
      }
      return api.play();
    },
    async seek(positionMs) {
      const pending = api.load();
      await pending;
      if (pending !== loading) return;
      if (native === undefined || snapshot.state === "idle") return;
      const clamped = Math.min(Math.max(0, positionMs), snapshot.durationMs);
      native!.seek(clamped);
      set({ positionMs: clamped, ...(snapshot.state === "ended" ? { state: "paused" as const } : {}) });
      events.onPlaybackProgress?.(clamped, snapshot.durationMs);
    },
    async seekToFraction(fraction) {
      const pending = api.load();
      await pending;
      if (pending !== loading) return;
      await api.seek(Math.min(1, Math.max(0, fraction)) * snapshot.durationMs);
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
    setBackgroundPlayback(next) {
      backgroundOptions = next === false ? undefined : next;
      const loaded = native !== undefined && snapshot.state !== "idle" && snapshot.state !== "loading";
      if (loaded) applyBackground(native!);
      return snapshot.background;
    },
    dispose() {
      stopPolling();
      // unload() also takes the system controls down and stops the background service.
      native?.unload();
      if (native !== undefined) native.onRemoteCommand = undefined;
      native = undefined;
      loading = undefined;
      if (playing === api) playing = undefined;
      set({ state: "idle", positionMs: 0, background: "off" });
      for (const stop of subscriptions) stop();
    },
  };
  return api;
}
