import { contributeFooter, declareOptionKeys, injectRegistration, type BuildContext } from "flyck/plugin";
import { parseNotifications } from "./notifications";
export * from "./notifications";
export default function plugin(context: BuildContext, options?: unknown) {
  parseNotifications(options);
  declareOptionKeys(context, "@flyck/notifications", { routeOptions: ["notification"], rootOptions: ["notification"] });
  contributeFooter(context, "@flyck/notifications", () => ({
    imports: ['import "@flyck/notifications"', 'import "@flyck/notifications/register"'],
  }));
  return [injectRegistration(context, "@flyck/notifications")];
}
