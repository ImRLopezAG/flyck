import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/IncomingUrls";

/** A URL the app was opened with, and what opened it: `link`, `shortcut` or `handoff`. */
export interface IncomingUrl {
  url: string;
  source: string;
  /** The window it arrived for; undefined when any window may open it. */
  windowId?: string;
}

/** Stops a listener. */
export interface UrlSubscription {
  remove: () => void;
}

/**
 * The URLs the app is opened with, which `NitroRouterSceneDelegate` and `NitroRouterActivity`
 * forward: the launch URL is kept until JavaScript asks for it, later ones are delivered as
 * events. Also answers whether the system asks for reduced motion.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridIncomingUrls" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridIncomingUrls" },
})
export declare class IncomingUrls extends HybridObject {
  public constructor();
  /** The URL the window was launched with, if any. */
  takeInitialUrl(windowId: string): IncomingUrl | undefined;
  /**
   * A random secret kept for the app's install. Widget and Live Activity URLs, and the intents
   * of shortcuts and new windows, carry it, so another app cannot pose as them.
   */
  installToken(): string;
  /** Receives each URL the app is opened with after launch, including any that arrived before. */
  addListener(listener: (url: IncomingUrl) => void): UrlSubscription;
  /**
   * Prepares a relaunch of the JavaScript runtime as if the app were opened with `url`, or with no
   * URL when it is undefined. Development tooling calls it before reloading the runtime.
   */
  prepareRelaunch(url: string | undefined): void;
  /** Whether the system's reduce-motion setting is on (Android: animations turned off). */
  isReduceMotionEnabled(): boolean;
}
