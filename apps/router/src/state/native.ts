import { NitroModules } from "nitro-core";
import type { AppLifecycle } from "../specs/AppLifecycle.nitro";
import { reportAppState, setConnectingWindow } from "./appState";

/** nitro-router's native app state, which `NitroRouterSceneDelegate` and `NitroRouterActivity` feed. */
export interface NativeAppState {
  /** Binds the next router to the window that connected last and records its current state. */
  connectWindow(): void;
}

/**
 * Forwards each window's native app state to the routers. Without the native module, as in an
 * app whose native project was not prepared since nitro-router was added, every window stays active.
 */
export function createNativeAppState(): NativeAppState | undefined {
  let module: AppLifecycle;
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
    const NativeAppLifecycle = NitroModules.getHybridClass("nitrorouter.AppLifecycle") as new () => AppLifecycle;
    module = new NativeAppLifecycle();
  } catch {
    return undefined;
  }
  module.addListener((windowId, state) => reportAppState(windowId, state));
  return {
    connectWindow() {
      const windowId = module.connectingWindowId();
      setConnectingWindow(windowId);
      reportAppState(windowId, module.getState(windowId));
    },
  };
}
