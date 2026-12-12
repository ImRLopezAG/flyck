import {
  contributeFooter,
  declareOptionKeys,
  injectRegistration,
  readRouterPluginEntry,
  type BuildContext,
  type ConventionOptions,
} from "flyck/plugin";
import { parseNotifications } from "./notifications";
import { NOTIFICATIONS, notificationsPlugins } from "./views";
export * from "./notifications";
export {
  NOTIFICATIONS,
  notificationTemplate,
  notificationTypes,
  notificationTypesPath,
  notificationsModule,
  notificationsPlugins,
  readNotificationDeclaration,
  readNotificationDeclarations,
  scanNotifications,
  syncNotificationTypes,
  type NotificationDeclaration,
} from "./views";
export default function plugin(context: BuildContext, options?: unknown) {
  parseNotifications(options);
  declareOptionKeys(context, "@flyck/notifications", { routeOptions: ["notification"], rootOptions: ["notification"] });
  contributeFooter(context, "@flyck/notifications", () => ({
    imports: ['import "@flyck/notifications"', 'import "@flyck/notifications/register"'],
  }));
  const conventions = (readRouterPluginEntry(context.root) ?? {}) as ConventionOptions;
  return [
    ...notificationsPlugins(context.root, conventions),
    // The notification registry, after the package's registration: each injected import is prepended.
    injectRegistration(context, "@flyck/notifications/notifications", { module: NOTIFICATIONS }),
    injectRegistration(context, "@flyck/notifications"),
  ];
}
