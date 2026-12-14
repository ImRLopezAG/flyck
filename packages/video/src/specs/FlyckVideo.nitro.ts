import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/FlyckVideoView";

/** How the video fills the view: the whole frame letterboxed, cropped to fill, or stretched. */
export type VideoContentFit = "contain" | "cover" | "fill";

/** What the player is doing. `buffering` is a stall during playback; `error` carries a message. */
export type VideoStatus = "idle" | "loading" | "ready" | "playing" | "buffering" | "paused" | "ended" | "error";

/**
 * A video player view: `AVPlayer` on iOS, shown through `AVPlayerViewController`'s view when
 * `controls` is on and an `AVPlayerLayer` when it is off, and Media3 ExoPlayer with `PlayerView`
 * on Android. Times are in seconds. The player exists only while the view is in a window: it is
 * released when the view leaves and created again, at the same position, when it returns.
 */
@iOS({ language: "swift", implementation: { className: "HybridFlyckVideoView" } })
@Android({ language: "kotlin", implementation: { className: "HybridFlyckVideoView" } })
export declare class FlyckVideoView extends View {
  public constructor();
  /** An http(s) or file:// URL; an empty string unloads the video. */
  source: string;
  /** Request headers for the source. */
  headers: Record<string, string>;
  pictureInPicture: boolean;
  controls: boolean;
  autoplay: boolean;
  loop: boolean;
  muted: boolean;
  contentFit: VideoContentFit;

  /** Called when the status changes, with the duration once known (0 before) and an error message for `error`. */
  onStatus?: (status: VideoStatus, duration: number, error: string) => void;
  /** Called about four times a second while playing, and after a seek. */
  onProgress?: (currentTime: number, duration: number) => void;
  /** Called when playback reaches the end; with `loop` it starts again right after. */
  onEnd?: () => void;

  /** Plays; after an error, loads the source again first. */
  play(): void;
  /** Whether the host supports PiP and this player opted in. */
  readonly pictureInPictureSupported: boolean;
  /** Returns whether the system accepted the request. */
  enterPictureInPicture(): boolean;
  /** Whether this player is showing in Picture in Picture now. */
  readonly pictureInPictureActive: boolean;
  /**
   * Called when this player enters or leaves Picture in Picture, by its own request, the system
   * controls or the system. While it is active the player stays alive even off screen.
   */
  onPictureInPicture?: (active: boolean) => void;
  pause(): void;
  /** Seeks to `seconds`, clamped to the video, and resolves once the frame there shows. Before the video is ready, it applies when it is. Rejects with no source or after an error. */
  seek(seconds: number): Promise<void>;
  readonly currentTime: number;
  readonly duration: number;
}
