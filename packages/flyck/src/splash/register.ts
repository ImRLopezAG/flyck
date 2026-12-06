import { createElement } from "react";
import { defineExtension } from "../extensions";
import { SplashOverlay } from "./SplashOverlay";

defineExtension({
  name: "@flyck/splash",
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
