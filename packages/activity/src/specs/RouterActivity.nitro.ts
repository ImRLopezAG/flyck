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
 * How a Live Activity asks to be shown. `island` is a Live Activity on iOS and a promoted Live
 * Update (status-bar chip and pinned card) on Android 16+; `notification` is a local notification
 * on iOS and the same ongoing notification without the promotion request on Android.
 */
export type LivePresentation = "island" | "notification";

/**
 * What the system shows now: `island` for a Live Activity or a promoted Live Update,
 * `notification` for an ordinary notification, `none` once nothing is shown (refused, dismissed,
 * declined or ended).
 */
export type LiveSurface = "island" | "notification" | "none";

/** The typed fields of a Live Activity state, which each platform maps onto its own surfaces. */
export interface LiveActivityFields {
  title?: string;
  text?: string;
  /**
   * The state's `short`: status-bar chip text on Android, compact trailing text for the widget
   * on iOS. Named apart from it because `short` is a C++ keyword.
   */
  shortText?: string;
  /** 0 to 100. */
  progress?: number;
  /** When a countdown ends, in milliseconds since the epoch. */
  endsAt?: number;
  /** A drawable resource name on Android, an SF Symbol name for the widget on iOS. */
  icon?: string;
}

/** Stops a Live Activity listener. */
export interface LiveActivitySubscription {
  remove: () => void;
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
  /** The JSON stored under `key` in the storage the app shares with its widgets, if any. */
  getWidgetData(key: string): string | undefined;
  /** Asks the system to refresh the app's widgets of `kind`, or all of them. */
  reloadWidgets(kind: string | undefined): void;
  /**
   * The kinds of the app's widgets on a home screen now: `WidgetCenter.getCurrentConfigurations`
   * on iOS, the receivers with `AppWidgetManager` ids on Android.
   */
  installedWidgetKinds(): Promise<string[]>;
  /**
   * Starts a Live Activity (iOS) or a Live Update notification (Android) of `name` with a JSON
   * content state, its typed fields, the URL a tap opens and the presentation it asks for.
   * Returns its id; throws when the system refuses it.
   */
  startLiveActivity(
    name: string,
    stateJson: string,
    fields: LiveActivityFields,
    url: string | undefined,
    presentation: LivePresentation,
  ): string;
  updateLiveActivity(id: string, stateJson: string, fields: LiveActivityFields): void;
  endLiveActivity(id: string): void;
  /** What the system shows for the activity `id` now. */
  liveActivitySurface(id: string): LiveSurface;
  /** Receives each change of a running activity's surface. */
  addLiveActivityListener(listener: (id: string, surface: LiveSurface) => void): LiveActivitySubscription;
  /**
   * Whether `island` can be granted: `canPostPromotedNotifications` on Android 16+ (false
   * before), `areActivitiesEnabled` on iOS.
   */
  canPromoteLiveActivities(): boolean;
  /** Opens the app's Live Update promotion setting on Android, the app's Settings page on iOS. */
  openLiveActivitySettings(): void;
}
