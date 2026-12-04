import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/RouterActivity";

/** A home-screen shortcut: its tap opens `href` in the app. */
export interface AppShortcut {
  id: string;
  title: string;
  subtitle?: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  /** The app href the shortcut opens, such as `/notes/42`. */
  href: string;
}

/** What a screen publishes for Handoff and Spotlight. */
export interface UserActivityOptions {
  title: string;
  /** The app href continuing the activity opens. */
  href: string;
  /** Offers the activity to the user's other devices. */
  handoff: boolean;
  /** Indexes the activity for Spotlight search. */
  spotlight: boolean;
}

/**
 * The app's activity surfaces: dynamic home-screen shortcuts, the activity the focused screen
 * publishes for Handoff and Spotlight (iOS only), widget data shared through the App Group, and
 * Live Activities. Taps and continuations arrive as incoming URLs with their source.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridRouterActivity" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridRouterActivity" },
})
export declare class RouterActivity extends HybridObject {
  public constructor();
  /** Replaces the app's dynamic shortcuts; an empty list removes them. */
  setShortcuts(shortcuts: AppShortcut[]): void;
  /** Publishes the window's current activity, or stops publishing it when `options` is undefined. */
  setUserActivity(windowId: string, options: UserActivityOptions | undefined): void;
  /** Writes `json` under `key` in the storage the app shares with its widgets. */
  setWidgetData(key: string, json: string): void;
  /** Asks the system to refresh the app's widgets of `kind`, or all of them. */
  reloadWidgets(kind: string | undefined): void;
  /**
   * Starts a Live Activity (iOS) or a Live Update notification (Android) of `name` with a JSON
   * content state and the URL a tap opens. Returns its id; throws when the system refuses it.
   */
  startLiveActivity(name: string, stateJson: string, url: string | undefined): string;
  updateLiveActivity(id: string, stateJson: string): void;
  endLiveActivity(id: string): void;
}
