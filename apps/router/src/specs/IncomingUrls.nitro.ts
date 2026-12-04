import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/IncomingUrls";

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
  /** The URL the app was launched with, if any. */
  takeInitialUrl(): string | undefined;
  /** Receives each URL the app is opened with after launch, including any that arrived before. */
  addListener(listener: (url: string) => void): UrlSubscription;
  /** Whether the system's reduce-motion setting is on (Android: animations turned off). */
  isReduceMotionEnabled(): boolean;
}
