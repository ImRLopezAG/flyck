import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  posixRelative,
  readRouterPluginEntry,
  resolveConventions,
  scanSuffixFiles,
  type ConventionOptions,
} from "flyck/plugin";
import type { Output, PlistValue } from "flyck/cli-kit";
import { readActivityEntry } from "./entries";
import { rendererSource } from "./reactWidgets";
import { extensionTarget } from "./widget";

type Dict = Record<string, PlistValue>;

/** The one Notification Content Extension that draws every `*.notification.tsx` expanded view. */
export const NOTIFICATION_VIEWS_TARGET = "FlyckNotificationViews";
const CONTENT_EXTENSION = "com.apple.usernotifications.content-extension";

/** The category a notification with a custom view posts in: `flyck.view.<id>`. */
export const notificationViewCategory = (id: string) => `flyck.view.${id}`;

/** A `*.notification.tsx` file and whether it declares an expanded view, read without running it. */
export interface NotificationViewDeclaration {
  id: string;
  file: string;
  expanded: boolean;
}

/**
 * The app's `*.notification.tsx` files under the routes folder, each checked for its
 * `createNotification("<id>")` and whether it has `expanded`. The content extension's categories
 * come from them.
 */
export function readNotificationViews(root: string, options: ConventionOptions = {}): NotificationViewDeclaration[] {
  const paths = resolveConventions(root, options);
  if (!existsSync(paths.routesDirectory)) return [];
  const prefix = (options as { routeFileIgnorePrefix?: string }).routeFileIgnorePrefix ?? "-";
  return scanSuffixFiles(paths.routesDirectory, "notification", prefix, paths.isIgnored).map(({ id, file }) => {
    const source = readFileSync(file, "utf8");
    const declared = /createNotification\(\s*(["'`])(.*?)\1\s*\)/.exec(source)?.[2];
    const where = posixRelative(root, file);
    if (declared === undefined) {
      throw new Error(`${where} must export \`Notification = createNotification("${id}")({...})\`.`);
    }
    if (declared !== id) {
      throw new Error(
        `${where}: createNotification("${declared}") should be createNotification("${id}"), the file's name.`,
      );
    }
    return { id, file, expanded: /\bexpanded\s*:/.test(source) };
  });
}

/** The content extension's Info.plist: its extension point, and one category per view. */
export function withNotificationViewsInfo(plist: Dict, ids: readonly string[], appGroup: string | undefined): Dict {
  const { FlyckAppGroup: _group, ...rest } = plist;
  return {
    ...rest,
    ...(appGroup === undefined ? {} : { FlyckAppGroup: appGroup }),
    NSExtension: {
      NSExtensionPointIdentifier: CONTENT_EXTENSION,
      NSExtensionPrincipalClass: "$(PRODUCT_MODULE_NAME).NotificationViewController",
      NSExtensionAttributes: {
        UNNotificationExtensionCategory: ids.map(notificationViewCategory),
        // The view replaces the title and body, as a custom big content view does on Android.
        UNNotificationExtensionDefaultContentHidden: true,
        UNNotificationExtensionInitialContentSizeRatio: 0.5,
        // Taps open the notification's route, as on Android.
        UNNotificationExtensionUserInteractionEnabled: false,
      },
    },
  };
}

/**
 * What `flyck setup` writes for the expanded views of the app's `*.notification.tsx` files: one
 * Notification Content Extension holding the shared layout renderer and the prebuilt view
 * controller, with a category per view. Nothing without views; Android needs no files, since
 * `@flyck/notifications` draws views as RemoteViews in the library.
 */
export function planNotificationViews(root: string): { outputs: Output[]; notes: string[] } {
  const conventions = (readRouterPluginEntry(root) ?? {}) as ConventionOptions;
  const views = readNotificationViews(root, conventions).filter((view) => view.expanded);
  if (views.length === 0 || !existsSync(join(root, "ios"))) return { outputs: [], notes: [] };
  const appGroup = readActivityEntry(root).widgets?.appGroup;
  const ids = views.map((view) => view.id);
  const target = extensionTarget(root, {
    target: NOTIFICATION_VIEWS_TARGET,
    key: "notification-views",
    title: "Notification Views",
    appGroup,
    info: (plist) => withNotificationViewsInfo(plist, ids, appGroup),
    // The extension uses no UserNotificationsUI symbol directly, so the linker would drop the
    // autolinked framework, and the system could not find the content extension's context class.
    extraSettings: {
      OTHER_LDFLAGS: ["$(inherited)", "-Xlinker", "-needed_framework", "-Xlinker", "UserNotificationsUI"],
    },
  });
  const folder = join(root, "ios", NOTIFICATION_VIEWS_TARGET);
  return {
    outputs: [
      ...target.outputs,
      { path: join(folder, "FlyckLayoutRenderer.swift"), text: rendererSource("FlyckLayoutRenderer.swift") },
      {
        path: join(folder, "NotificationViewController.swift"),
        text: rendererSource("NotificationViewController.swift"),
      },
    ],
    notes: target.notes,
  };
}
