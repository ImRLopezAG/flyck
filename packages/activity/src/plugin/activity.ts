import type { Plugin } from "rolldown";
import { parseShortcuts, type StaticShortcut } from "./shortcuts";

/** The app.json entry these options belong to. */
export const ACTIVITY_ENTRY = "@flyck/activity/plugin";

/** The options of the `@flyck/activity/plugin` entry in app.json, which `flyck setup` writes natively. */
export interface ActivityPluginOptions {
  /** Static home-screen shortcuts. */
  shortcuts?: StaticShortcut[] | undefined;
  /** The App Group the app shares with its widgets. */
  widgets?: WidgetsOptions | undefined;
  /** Whether the app runs Live Activities (iOS) and Live Updates (Android). */
  liveActivities?: boolean | undefined;
}

/** The `widgets` plugin option: the App Group the app shares with its widgets. */
export interface WidgetsOptions {
  /** An iOS App Group id such as `group.com.example.app`; `setup` adds it to the entitlements. */
  appGroup: string;
}

const APP_GROUP = /^group\.[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export function parseWidgets(input: unknown): WidgetsOptions {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`${ACTIVITY_ENTRY} option "widgets" must be an object.`);
  }
  const { appGroup, ...rest } = input as Record<string, unknown>;
  const unknown = Object.keys(rest)[0];
  if (unknown !== undefined) throw new Error(`Unknown ${ACTIVITY_ENTRY} option "widgets.${unknown}".`);
  if (typeof appGroup !== "string" || !APP_GROUP.test(appGroup)) {
    throw new Error(`widgets.appGroup must be an App Group id such as "group.com.example.app".`);
  }
  return { appGroup };
}

export function parseLiveActivities(input: unknown): boolean {
  if (typeof input !== "boolean") throw new Error(`${ACTIVITY_ENTRY} option "liveActivities" must be true or false.`);
  return input;
}

/** Validates the `@flyck/activity/plugin` options. */
export function parseActivity(input: unknown): ActivityPluginOptions {
  if (input === undefined) return {};
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`${ACTIVITY_ENTRY} options must be an object.`);
  }
  const options: ActivityPluginOptions = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "shortcuts") options.shortcuts = parseShortcuts(value);
    else if (key === "widgets") options.widgets = parseWidgets(value);
    else if (key === "liveActivities") options.liveActivities = parseLiveActivities(value);
    else throw new Error(`Unknown ${ACTIVITY_ENTRY} option "${key}".`);
  }
  return options;
}

/**
 * The `@flyck/activity/plugin` bundler plugin. Its options only drive `flyck setup`; the bundle
 * checks them so a wrong value fails the build too.
 */
export default function flyckActivity(_context: { root: string }, input?: unknown): Plugin {
  parseActivity(input);
  return { name: "flyck:activity" };
}
