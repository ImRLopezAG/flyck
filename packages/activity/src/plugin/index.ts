import { contributeFooter, declareOptionKeys, injectRegistration, type BuildContext } from "flyck/plugin";
import { parseActivity } from "./activity";
export * from "./activity";
export default function plugin(context: BuildContext, options?: unknown) {
  parseActivity(options);
  declareOptionKeys(context, "@flyck/activity", { routeOptions: [], rootOptions: [] });
  contributeFooter(context, "@flyck/activity", () => ({
    imports: ['import "@flyck/activity"', 'import "@flyck/activity/register"'],
  }));
  return [injectRegistration(context, "@flyck/activity")];
}
