import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/NavigationState";

/** Navigation state the operating system kept for a window it closed, and when it kept it. */
export interface SavedNavigationState {
  snapshot: string;
  /** Milliseconds since the epoch. */
  savedAt: number;
}

/**
 * Each window's navigation snapshot, which `NitroRouterSceneDelegate` hands to the scene's
 * `stateRestorationActivity` and `NitroRouterActivity` to its saved-instance bundle when the
 * system asks for them. The system gives them back only when it, not the user, closed the app.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridNavigationState" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridNavigationState" },
})
export declare class NavigationState extends HybridObject {
  public constructor();
  /** Replaces the snapshot the system gets for the window when it next saves state. */
  save(windowId: string, snapshot: string): void;
  /**
   * Prepares a relaunch of the JavaScript runtime: with `restore`, the window's latest snapshot is
   * restored as after a close by the system; without it, nothing is. Development tooling calls it
   * before reloading the runtime.
   */
  prepareRelaunch(windowId: string, restore: boolean): void;
  /** The snapshot the system restored for the window at launch; undefined when it restored none. */
  takeRestored(windowId: string): SavedNavigationState | undefined;
}
