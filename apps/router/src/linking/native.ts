import type { IncomingUrls } from "../specs/IncomingUrls.nitro";
import type { IncomingUrlSource } from "./linking";
import { loadHybrid } from "../native/hybrid";

export interface NativeLinking {
  source: IncomingUrlSource;
  installToken(): string;
  isReduceMotionEnabled(): boolean;
}

/**
 * nitro-router's native module, which `NitroRouterSceneDelegate` and `NitroRouterActivity` feed.
 * Without it, as in an app whose native project was not prepared since nitro-router was added,
 * deep links are off and development builds warn.
 */
export function createNativeLinking(): NativeLinking | undefined {
  const module = loadHybrid<IncomingUrls>("IncomingUrls", (error) => {
    if (process.env.NODE_ENV !== "production") {
      console.warn("nitro-router: the native module is missing, so deep links are off. Run nitro-ui prepare.", error);
    }
  });
  if (module === undefined) return undefined;
  return {
    source: {
      takeInitialUrl: (windowId) => module.takeInitialUrl(windowId),
      subscribe(listener) {
        const subscription = module.addListener(listener);
        return () => subscription.remove();
      },
    },
    installToken: () => module.installToken(),
    isReduceMotionEnabled: () => module.isReduceMotionEnabled(),
  };
}
