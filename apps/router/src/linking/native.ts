import { NitroModules } from "nitro-core";
import type { IncomingUrls } from "../specs/IncomingUrls.nitro";
import type { IncomingUrlSource } from "./linking";

export interface NativeLinking {
  source: IncomingUrlSource;
  isReduceMotionEnabled(): boolean;
}

/**
 * nitro-router's native module, which `NitroRouterSceneDelegate` and `NitroRouterActivity` feed.
 * Without it, as in an app whose native project was not prepared since nitro-router was added,
 * deep links are off and development builds warn.
 */
export function createNativeLinking(): NativeLinking | undefined {
  let module: IncomingUrls;
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
    const NativeIncomingUrls = NitroModules.getHybridClass("nitrorouter.IncomingUrls") as new () => IncomingUrls;
    module = new NativeIncomingUrls();
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("nitro-router: the native module is missing, so deep links are off. Run nitro-ui prepare.", error);
    }
    return undefined;
  }
  return {
    source: {
      takeInitialUrl: () => module.takeInitialUrl(),
      subscribe(listener) {
        const subscription = module.addListener(listener);
        return () => subscription.remove();
      },
    },
    isReduceMotionEnabled: () => module.isReduceMotionEnabled(),
  };
}
