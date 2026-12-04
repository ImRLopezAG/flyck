import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/AppLifecycle";

/** Whether a window is in the foreground and taking input, visible but not, or off screen. */
export type WindowState = "active" | "inactive" | "background";

/** Stops an app state listener. */
export interface AppStateSubscription {
  remove: () => void;
}

/**
 * The app state of each window, which `NitroRouterSceneDelegate` (one window per scene) and
 * `NitroRouterActivity` (one window per task) forward from their lifecycle callbacks.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridAppLifecycle" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridAppLifecycle" },
})
export declare class AppLifecycle extends HybridObject {
  public constructor();
  /** The id of the window that connected last, which JavaScript is creating a router for. */
  connectingWindowId(): string;
  /** A window's current state; `active` for a window that reported nothing yet. */
  getState(windowId: string): WindowState;
  /** Receives each window's state changes. */
  addListener(listener: (windowId: string, state: WindowState) => void): AppStateSubscription;
  /**
   * Opens `href` in a new window: a new scene on iPadOS, a new task beside the current one on
   * Android. Returns false where the app or device has a single window.
   */
  openWindow(href: string): boolean;
}
