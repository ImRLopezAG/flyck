import type { Image } from "nitro-ui-renderer";
import type { ComponentProps, ComponentType } from "react";
import type { IntroTiming } from "./latch";

type ImageSource = ComponentProps<typeof Image>["image"];

/** What nitro-router/plugin serves from the `splash` option. */
export interface SplashConfig {
  backgroundColor?: number | undefined;
  darkBackgroundColor?: number | undefined;
  image?: ImageSource | undefined;
  darkImage?: ImageSource | undefined;
  intro?:
    | (IntroTiming & {
        image?: ImageSource | undefined;
        /** The video's resource name, copied into the native projects by `nitro-router splash`. */
        video?: string | undefined;
        resizeMode?: "contain" | "cover";
        loadVideo?: (() => Promise<{ SplashVideo: ComponentType<SplashVideoProps> }>) | undefined;
      })
    | undefined;
}

export interface SplashVideoProps {
  source: string;
  resizeMode?: "contain" | "cover";
  onEnd: () => void;
  layout?: object;
}

/** The splash an app configured, if any. */
export type MaybeSplashConfig = SplashConfig | undefined;
