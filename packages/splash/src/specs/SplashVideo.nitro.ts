import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/SplashVideo";

/** How the video fills the view. */
export type SplashVideoResizeMode = "contain" | "cover";

/** A muted video without controls, played once from the app bundle. */
@Android({
  language: "kotlin",
  implementation: { className: "HybridSplashVideo" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridSplashVideo" },
})
export declare class SplashVideo extends View {
  public constructor();
  /** The video's file name in the app bundle (iOS) or `res/raw` (Android), with or without its extension. */
  source: string;
  resizeMode: SplashVideoResizeMode;
  /** Called once when the video reaches its end, or fails to play. */
  onEnd?: () => void;
}
