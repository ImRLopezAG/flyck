/** The `widgets` plugin option: the App Group the app shares with its widgets. */
export interface WidgetsOptions {
  /** An iOS App Group id such as `group.com.example.app`; `setup` adds it to the entitlements. */
  appGroup: string;
}

const APP_GROUP = /^group\.[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export function parseWidgets(input: unknown): WidgetsOptions {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`nitro-router/plugin option "widgets" must be an object.`);
  }
  const { appGroup, ...rest } = input as Record<string, unknown>;
  const unknown = Object.keys(rest)[0];
  if (unknown !== undefined) throw new Error(`Unknown nitro-router/plugin option "widgets.${unknown}".`);
  if (typeof appGroup !== "string" || !APP_GROUP.test(appGroup)) {
    throw new Error(`widgets.appGroup must be an App Group id such as "group.com.example.app".`);
  }
  return { appGroup };
}

export function parseLiveActivities(input: unknown): boolean {
  if (typeof input !== "boolean") throw new Error(`nitro-router/plugin option "liveActivities" must be true or false.`);
  return input;
}
