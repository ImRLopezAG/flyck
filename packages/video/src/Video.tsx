import { forwardRef, useImperativeHandle, useRef, type ForwardedRef } from "react";
import { NitroModules } from "nitro-core";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { FlyckVideoView, VideoContentFit, VideoStatus } from "./specs/FlyckVideo.nitro";

export type { VideoContentFit, VideoStatus } from "./specs/FlyckVideo.nitro";

/** A video URL, or a URL with request headers. */
export type VideoSource = string | { uri: string; headers?: Record<string, string> };

/** What `onStatus` reports. `duration` is in seconds, 0 until known; `error` is set for `error`. */
export interface VideoStatusEvent {
  status: VideoStatus;
  duration: number;
  error?: string;
}

/** What `onProgress` reports, in seconds. */
export interface VideoProgressEvent {
  currentTime: number;
  duration: number;
}

export interface VideoProps extends Omit<SharedViewProps, "children"> {
  /** An http(s) or `file://` URL, or `{ uri, headers }`. Null shows nothing. */
  source: VideoSource | null | undefined;
  /** Shows the system playback controls. Defaults to false. */
  controls?: boolean;
  /** Enables PiP on configured hosts. Defaults to false. */
  pictureInPicture?: boolean;
  /** Starts playing as soon as the video is ready. Defaults to false. */
  autoplay?: boolean;
  /** Starts again at the end. Defaults to false. */
  loop?: boolean;
  muted?: boolean;
  /** How the video fills the view. Defaults to `contain`. */
  contentFit?: VideoContentFit;
  onStatus?: (event: VideoStatusEvent) => void;
  /** About four times a second while playing, and after each seek. */
  onProgress?: (event: VideoProgressEvent) => void;
  onEnd?: () => void;
  /**
   * The player entered or left Picture in Picture, from `enterPictureInPicture()`, the system
   * controls or the system. Hide surrounding chrome while it is active. Keep the player mounted:
   * while active it keeps playing even when its screen is off the stack.
   */
  onPictureInPictureChange?: (active: boolean) => void;
}

/** Controls a `Video` from a ref. */
export interface VideoRef {
  /** Plays. After an error, it loads the source again first, such as once the network is back. */
  play(): void;
  /** Whether the host supports PiP and this player opted in. */
  readonly pictureInPictureSupported: boolean;
  /** Returns whether the system accepted the request. */
  enterPictureInPicture(): boolean;
  /** Whether this player is in Picture in Picture now. */
  readonly pictureInPictureActive: boolean;
  pause(): void;
  /**
   * Seeks to `seconds`, clamped to the video, and resolves once there. Before the video is ready,
   * it applies when it is; a newer seek replaces it. Rejects with no source or after an error.
   */
  seek(seconds: number): Promise<void>;
  /** Seeks to the start and plays. */
  replay(): Promise<void>;
  /** Seconds. */
  readonly currentTime: number;
  /** Seconds, 0 until known. */
  readonly duration: number;
}

const CONTENT_FITS: readonly VideoContentFit[] = ["contain", "cover", "fill"];

interface NativeVideoProps extends Omit<SharedViewProps, "children"> {
  source: string;
  headers: Record<string, string>;
  pictureInPicture: boolean;
  controls: boolean;
  autoplay: boolean;
  loop: boolean;
  muted: boolean;
  contentFit: VideoContentFit;
  onStatus?: (status: VideoStatus, duration: number, error: string) => void;
  onProgress?: (currentTime: number, duration: number) => void;
  onEnd?: () => void;
  onPictureInPicture?: (active: boolean) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckVideo: { view: FlyckVideoView; props: NativeVideoProps };
  }
}

function createView(): FlyckVideoView {
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it.
    const Video = NitroModules.getHybridClass("flyck_video.FlyckVideoView") as new () => FlyckVideoView;
    return new Video();
  } catch (cause) {
    throw new Error(
      "flyck: Video needs @flyck/video's native view. Run `bunx flyck add video`, then rebuild the app (nitro-ui ios / nitro-ui android).",
      { cause },
    );
  }
}

const NativeVideo = registerView("FlyckVideo", createView, {
  ...viewPropsSetters,
  source: (view, value) => {
    view.source = value ?? "";
  },
  headers: (view, value) => {
    view.headers = value ?? {};
  },
  pictureInPicture: (view, value) => {
    view.pictureInPicture = value ?? false;
  },
  controls: (view, value) => {
    view.controls = value ?? false;
  },
  autoplay: (view, value) => {
    view.autoplay = value ?? false;
  },
  loop: (view, value) => {
    view.loop = value ?? false;
  },
  muted: (view, value) => {
    view.muted = value ?? false;
  },
  contentFit: (view, value) => {
    view.contentFit = value ?? "contain";
  },
  onStatus: (view, value) => {
    view.onStatus = value;
  },
  onProgress: (view, value) => {
    view.onProgress = value;
  },
  onEnd: (view, value) => {
    view.onEnd = value;
  },
  onPictureInPicture: (view, value) => {
    view.onPictureInPicture = value;
  },
});

/** The URL and headers of a source, checked. */
export function resolveVideoSource(source: VideoSource | null | undefined): {
  uri: string;
  headers: Record<string, string>;
} {
  if (source === null || source === undefined) return { uri: "", headers: {} };
  const { uri, headers = {} } = typeof source === "string" ? { uri: source } : source;
  if (typeof uri !== "string" || !/^(https?|file):\/\//i.test(uri))
    throw new TypeError(`flyck: Video needs an http(s) or file:// URL, not ${JSON.stringify(uri)}.`);
  return { uri, headers };
}

function VideoView(props: VideoProps, ref: ForwardedRef<VideoRef>) {
  const {
    source,
    controls = false,
    pictureInPicture = false,
    autoplay = false,
    loop = false,
    muted = false,
    contentFit = "contain",
    onStatus,
    onProgress,
    onEnd,
    onPictureInPictureChange,
    ...rest
  } = props;
  if (!CONTENT_FITS.includes(contentFit))
    throw new RangeError(
      `flyck: Video contentFit must be one of ${CONTENT_FITS.join(", ")}, not ${JSON.stringify(contentFit)}.`,
    );
  const { uri, headers } = resolveVideoSource(source);
  const native = useRef<FlyckVideoView>(null);
  // The native view keeps one callback each, set once: a new callback on every render would cost
  // a property write and could miss an event between two renders.
  const latest = useRef({ onStatus, onProgress, onEnd, onPictureInPictureChange });
  latest.current = { onStatus, onProgress, onEnd, onPictureInPictureChange };
  const callbacks = useRef({
    onStatus: (status: VideoStatus, duration: number, error: string) =>
      latest.current.onStatus?.(status === "error" ? { status, duration, error } : { status, duration }),
    onProgress: (currentTime: number, duration: number) => latest.current.onProgress?.({ currentTime, duration }),
    onEnd: () => latest.current.onEnd?.(),
    onPictureInPicture: (active: boolean) => latest.current.onPictureInPictureChange?.(active),
  });

  useImperativeHandle(
    ref,
    () => ({
      play: () => native.current?.play(),
      get pictureInPictureSupported() {
        return native.current?.pictureInPictureSupported ?? false;
      },
      enterPictureInPicture: () => native.current?.enterPictureInPicture?.() ?? false,
      get pictureInPictureActive() {
        return native.current?.pictureInPictureActive ?? false;
      },
      pause: () => native.current?.pause(),
      seek: async (seconds) => {
        if (!Number.isFinite(seconds) || seconds < 0)
          throw new RangeError(`flyck: Video seek needs a time of 0 or more seconds, not ${seconds}.`);
        await native.current?.seek(seconds);
      },
      replay: async () => {
        await native.current?.seek(0);
        native.current?.play();
      },
      get currentTime() {
        return native.current?.currentTime ?? 0;
      },
      get duration() {
        return native.current?.duration ?? 0;
      },
    }),
    [],
  );

  return (
    <NativeVideo
      {...rest}
      ref={native}
      source={uri}
      headers={headers}
      controls={controls}
      pictureInPicture={pictureInPicture}
      autoplay={autoplay}
      loop={loop}
      muted={muted}
      contentFit={contentFit}
      onStatus={callbacks.current.onStatus}
      onProgress={callbacks.current.onProgress}
      onEnd={callbacks.current.onEnd}
      onPictureInPicture={callbacks.current.onPictureInPicture}
    />
  );
}

/**
 * A video player: `AVPlayer` on iOS and Media3 ExoPlayer on Android, with the system controls when
 * `controls` is on. Control it from a ref: `play()`, `pause()`, `seek(seconds)` and `replay()`.
 */
export const Video = forwardRef(VideoView);
