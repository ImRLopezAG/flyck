import { createElement } from "react";
import { defineExtension } from "flyck/kit";
import { connectDevtools, type DevtoolsClientOptions } from "./client";
import { nativeRelaunch } from "./relaunch";
import { DevtoolsOverlay } from "./overlay";

defineExtension({
  name: "@flyck/devtools",
  services: {
    connectNativeInspector: (options: DevtoolsClientOptions) =>
      connectDevtools({
        ...options,
        relaunch: (options) => {
          const relaunch = nativeRelaunch();
          if (relaunch === undefined) console.warn("flyck devtools: relaunching needs flyck's native module.");
          else relaunch(options);
        },
      }),
  },
  overlays: [
    {
      layer: 10,
      enabled: () => process.env.NODE_ENV !== "production",
      component: ({ router, reduceMotion }) => createElement(DevtoolsOverlay, { router, reduceMotion }),
    },
  ],
});
