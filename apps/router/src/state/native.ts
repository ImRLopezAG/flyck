import type { AppLifecycle } from "../specs/AppLifecycle.nitro";
import { reportAppState, setConnectingWindow } from "./appState";
import { loadHybrid } from "../native/hybrid";

/** nitro-router's native app state, which `NitroRouterSceneDelegate` and `NitroRouterActivity` feed. */
export interface NativeAppState {
  /** Binds the next router to the window that connected last and records its current state. */
  connectWindow(): void;
  /** Opens an app href in a new window; false where there is a single window. */
  openWindow(href: string): boolean;
}

/**
 * Forwards each window's native app state to the routers. Without the native module, as in an
 * app whose native project was not prepared since nitro-router was added, every window stays active.
 */
export function createNativeAppState(): NativeAppState | undefined {
  const module = loadHybrid<AppLifecycle>("AppLifecycle");
  if (module === undefined) return undefined;
  module.addListener((windowId, state) => reportAppState(windowId, state));
  return {
    connectWindow() {
      const windowId = module.connectingWindowId();
      setConnectingWindow(windowId);
      reportAppState(windowId, module.getState(windowId));
    },
    openWindow: (href) => module.openWindow(href),
  };
}
