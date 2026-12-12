import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { nativeActivity } from "./native";
import { hrefOf, type RouteTarget } from "flyck/kit";
import { markedUrl } from "./widgets";
import type {
  LiveActivityFields,
  LiveActivitySubscription,
  LivePresentation,
  LiveSurface,
  RouterActivity,
} from "./specs/RouterActivity.nitro";

export type { LivePresentation, LiveSurface };

/**
 * The fields of a Live Activity state that flyck reads. Any other keys go to the widget
 * extension's JSON untouched.
 */
export interface LiveActivityState {
  /** The notification title on Android; the activity name when missing. */
  title?: string;
  /** The notification text on Android. */
  text?: string;
  /**
   * The status-bar chip text on Android 16+ (`setShortCriticalText`). Keep it to about 5
   * characters, like "6 min" or "3/10": the chip is at most 96 dp wide and drops text that
   * doesn't fit around the device's cutout. On iOS the widget reads it for compact trailing.
   */
  short?: string;
  /** Progress from 0 to 100. */
  progress?: number;
  /**
   * When a countdown ends, as a `Date` or milliseconds since the epoch. On Android it sets the
   * notification time and a counting-down chronometer, which the chip shows when there is no
   * `short`. On iOS the widget reads it, for example with `Text(timerInterval:)`.
   */
  endsAt?: Date | number;
  /**
   * The small icon: a drawable resource name on Android, which the chip shows alone when its
   * text doesn't fit; an SF Symbol name the widget can read on iOS.
   */
  icon?: string;
}

/** A running Live Activity, or Live Update notification on Android. */
export interface LiveActivityHandle<TState> {
  readonly id: string;
  /** The presentation `start` asked for. */
  readonly presentation: LivePresentation;
  /**
   * What the system shows now, read again on each access. It can change after `start`: on iOS
   * the first activity asks the person to allow Live Activities after `start` returns, and
   * declining ends it (`"none"`); on Android the person can demote a Live Update to a plain
   * notification or dismiss it.
   */
  readonly surface: LiveSurface;
  /** Calls `listener` when `surface` changes, until the returned function is called. */
  onSurfaceChange(listener: (surface: LiveSurface) => void): () => void;
  /** Replaces the activity's state; it can add the typed fields `start` left out. */
  update(state: TState & LiveActivityState): void;
  /** Ends the activity and removes it. */
  end(): void;
}

/** What `LiveActivity.start` takes. */
export interface LiveActivityOptions<TState, TRouter extends AnyRouter, TTo extends string | undefined> {
  state: TState & LiveActivityState;
  url?: RouteTarget<TRouter, TTo>;
  /**
   * `"island"` (the default) is a Live Activity on iOS and a promoted Live Update on Android 16+:
   * the status-bar chip and a pinned card. `"notification"` is a local notification on iOS and
   * the same ongoing notification without the promotion request on Android.
   */
  presentation?: LivePresentation;
}

const PRESENTATIONS: readonly LivePresentation[] = ["island", "notification"];
/** The chip shows text under 7 characters whole. */
const SHORT_WARN_LENGTH = 7;

function fail(message: string): never {
  throw new TypeError(`flyck: ${message}`);
}

function optionalString(state: Record<string, unknown>, key: string, strict: boolean): string | undefined {
  const value = state[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value;
  // title and text were read with Android's optString, which turned numbers into text.
  if (!strict && (typeof value === "number" || typeof value === "boolean")) return String(value);
  return fail(`Live Activity state "${key}" must be a string.`);
}

/**
 * The typed fields flyck maps onto each platform, checked and normalized from `state`. A state
 * that isn't an object has none; iOS still passes it to the widget as JSON.
 */
export function liveActivityFields(state: unknown): LiveActivityFields {
  if (typeof state !== "object" || state === null || Array.isArray(state) || state instanceof Date) return {};
  const record = state as Record<string, unknown>;
  const fields: LiveActivityFields = {};
  const title = optionalString(record, "title", false);
  if (title !== undefined) fields.title = title;
  const text = optionalString(record, "text", false);
  if (text !== undefined) fields.text = text;
  const short = optionalString(record, "short", true);
  if (short !== undefined) {
    if (process.env.NODE_ENV !== "production" && short.length >= SHORT_WARN_LENGTH) {
      console.warn(
        `flyck: Live Activity "short" text "${short}" may not fit the Android chip; keep it to about 5 characters.`,
      );
    }
    fields.shortText = short;
  }
  if (record.progress !== undefined && record.progress !== null) {
    const progress = Number(record.progress);
    if (!Number.isFinite(progress)) fail(`Live Activity state "progress" must be a number from 0 to 100.`);
    fields.progress = Math.min(100, Math.max(0, progress));
  }
  if (record.endsAt !== undefined && record.endsAt !== null) {
    const endsAt = record.endsAt instanceof Date ? record.endsAt.getTime() : record.endsAt;
    if (typeof endsAt !== "number" || !Number.isFinite(endsAt)) {
      fail(`Live Activity state "endsAt" must be a Date or milliseconds since the epoch.`);
    }
    fields.endsAt = endsAt;
  }
  const icon = optionalString(record, "icon", true);
  if (icon !== undefined) fields.icon = icon;
  return fields;
}

function stateJson(state: unknown): string {
  // Dates go to the widget as milliseconds, like the typed field.
  return JSON.stringify(state, function (key, value: unknown) {
    const raw = (this as Record<string, unknown>)[key];
    return raw instanceof Date ? raw.getTime() : value;
  });
}

type SurfaceListener = (surface: LiveSurface) => void;
const listeners = new Map<string, Set<SurfaceListener>>();
let subscription: LiveActivitySubscription | undefined;

function listen(native: RouterActivity, id: string, listener: SurfaceListener): () => void {
  subscription ??= native.addLiveActivityListener((activityId, surface) => {
    for (const receive of listeners.get(activityId) ?? []) receive(surface);
  });
  let set = listeners.get(id);
  if (set === undefined) listeners.set(id, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0 && listeners.get(id) === set) listeners.delete(id);
  };
}

function requireNative(): RouterActivity {
  const native = nativeActivity();
  if (native === undefined) throw new Error("flyck: Live Activities need flyck's native module.");
  return native;
}

export const LiveActivity = {
  /**
   * Starts a Live Activity of `name`, which the app's widget extension draws from the JSON
   * `state`. On Android it is a Live Update: an ongoing notification showing the state's
   * `title`, `text` and `progress` (0–100), with `short` or `endsAt` in the status-bar chip once
   * promoted. A tap opens `url` through `router.openUrl` with `source: 'liveActivity'`. Throws
   * when the system refuses it, as with Live Activities or notifications off.
   */
  start<TState, TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = string>(
    name: string,
    options: LiveActivityOptions<TState, TRouter, TTo>,
  ): LiveActivityHandle<TState> {
    const presentation = options.presentation ?? "island";
    if (!PRESENTATIONS.includes(presentation)) fail(`unknown Live Activity presentation "${String(presentation)}".`);
    const fields = liveActivityFields(options.state);
    const native = requireNative();
    const url =
      options.url === undefined
        ? undefined
        : markedUrl(hrefOf(options.url as RouteTarget<AnyRouter, string>), "liveActivity");
    const id = native.startLiveActivity(name, stateJson(options.state), fields, url, presentation);
    return {
      id,
      presentation,
      get surface() {
        return native.liveActivitySurface(id);
      },
      onSurfaceChange: (listener) => listen(native, id, listener),
      update: (state) => native.updateLiveActivity(id, stateJson(state), liveActivityFields(state)),
      end: () => {
        native.endLiveActivity(id);
        listeners.delete(id);
      },
    };
  },

  /**
   * Whether `"island"` can be granted now. Android 16+: the app may post promoted notifications
   * (`canPostPromotedNotifications`); false on older Android. iOS: Live Activities are on for
   * the app (`areActivitiesEnabled`). False without the native module.
   */
  canPromote(): boolean {
    return nativeActivity()?.canPromoteLiveActivities() ?? false;
  },

  /**
   * Opens the setting that controls `"island"`: the app's Live Update promotion switch on
   * Android 16+ (its notification settings before), the app's page in Settings on iOS.
   */
  openPromotionSettings(): void {
    requireNative().openLiveActivitySettings();
  },
};
