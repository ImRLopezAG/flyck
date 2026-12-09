import { createStore, type Readable } from "@tanstack/store";
import { audioNatives } from "./native";
import type { AudioPlayer } from "./specs/Audio.nitro";

/** What a player is doing. `interrupted` is a pause the system made, such as for a call. */
export type PlayerState = "idle" | "loading" | "paused" | "playing" | "ended" | "interrupted";

export interface PlayerSnapshot {
  state: PlayerState;
  positionMs: number;
  durationMs: number;
  /** `positionMs / durationMs`, from 0 to 1. */
  progress: number;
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
  onError?(error: unknown): void;
}

export interface VoicePlayerOptions extends VoicePlayerEvents {
  /** How often the position is read while playing, in milliseconds. Defaults to 50. */
  tickMs?: number;
  /**
   * Pause any other voice player when this one plays, as a messenger does. Defaults to true.
   */
  exclusive?: boolean;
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
  /** The snapshot as a `@tanstack/store` store, for `useStore` from `flyck/store` with a selector. */
  readonly store: Readable<PlayerSnapshot>;
  setEvents(events: VoicePlayerEvents): void;
  /** Stops and closes the file. */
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
  let native: AudioPlayer | undefined;
  let loading: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const subscriptions = new Set<() => void>();
  let snapshot: PlayerSnapshot = { state: "idle", positionMs: 0, durationMs: knownDurationMs, progress: 0 };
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

  const api: VoicePlayer = {
    uri,
    load() {
      loading ??= (async () => {
        set({ state: "loading" });
        const player = audioNatives().player();
        native = player;
        // dispose() during the load replaces `native`; this load is then stale.
        const stale = () => native !== player;
        try {
          const durationMs = await player.load(uri);
          if (stale()) {
            player.unload();
            return;
          }
          set({ state: "paused", durationMs, positionMs: 0 });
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
      await api.load();
      // Disposed while loading: there is nothing to play.
      if (native === undefined || snapshot.state === "idle") return;
      if (exclusive && playing !== undefined && playing !== api) playing.pause();
      playing = api;
      native!.play();
      set({ state: "playing", positionMs: snapshot.state === "ended" ? 0 : snapshot.positionMs });
      stopPolling();
      timer = setInterval(tick, tickMs);
      events.onPlay?.();
    },
    pause() {
      if (snapshot.state !== "playing") return;
      native?.pause();
      stopPolling();
      set({ state: "paused", positionMs: native?.positionMs() ?? snapshot.positionMs });
      if (playing === api) playing = undefined;
      events.onPause?.();
    },
    toggle() {
      if (snapshot.state === "playing") {
        api.pause();
        return Promise.resolve();
      }
      return api.play();
    },
    async seek(positionMs) {
      await api.load();
      if (native === undefined || snapshot.state === "idle") return;
      const clamped = Math.min(Math.max(0, positionMs), snapshot.durationMs);
      native!.seek(clamped);
      set({ positionMs: clamped, ...(snapshot.state === "ended" ? { state: "paused" as const } : {}) });
      events.onPlaybackProgress?.(clamped, snapshot.durationMs);
    },
    async seekToFraction(fraction) {
      await api.load();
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
    dispose() {
      stopPolling();
      native?.unload();
      native = undefined;
      loading = undefined;
      if (playing === api) playing = undefined;
      set({ state: "idle", positionMs: 0 });
      for (const stop of [...subscriptions]) stop();
    },
  };
  return api;
}
