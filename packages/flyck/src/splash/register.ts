import { createElement } from "react";
import { defineExtension } from "../extensions";
import { SplashOverlay } from "./SplashOverlay";

defineExtension({
  // The static splash is flyck's own; `@flyck/splash` adds only the intro's video player.
  name: "flyck:splash",
  overlays: [
    {
      layer: 20,
      enabled: ({ splash }) => splash !== undefined,
      component: ({ splash, router, onSplashReady, onSplashHidden, reduceMotion }) =>
        createElement(SplashOverlay, {
          splash,
          router,
          onFirstFrame: onSplashReady,
          onHidden: onSplashHidden,
          reduceMotion,
        }),
    },
  ],
});
