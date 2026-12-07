import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { create } from "./hybrid";
import type { SplashVideo as NativeSplashVideo, SplashVideoResizeMode } from "./specs/SplashVideo.nitro";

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

/** flyck's splash video intro: muted, no controls, played once. */
export const SplashVideo = registerView("SplashVideo", () => create<NativeSplashVideo>("SplashVideo"), {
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
