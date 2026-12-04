import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { SplashVideo as NativeSplashVideo, type SplashVideoResizeMode } from "./specs/SplashVideo.nitro";

export interface SplashVideoProps extends Omit<SharedViewProps, "children"> {
  source: string;
  resizeMode?: SplashVideoResizeMode;
  onEnd: () => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    SplashVideo: { view: NativeSplashVideo; props: SplashVideoProps };
  }
}

/** nitro-router's splash video intro: muted, no controls, played once. */
export const SplashVideo = registerView("SplashVideo", () => new NativeSplashVideo(), {
  ...viewPropsSetters,
  source: (view, source) => {
    view.source = source;
  },
  resizeMode: (view, mode) => {
    view.resizeMode = mode ?? "cover";
  },
  onEnd: (view, onEnd) => {
    view.onEnd = onEnd;
  },
});

export type { SplashVideoResizeMode };
