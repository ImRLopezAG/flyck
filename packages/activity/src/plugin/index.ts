import {
  contributeFooter,
  declareOptionKeys,
  injectRegistration,
  readRouterPluginEntry,
  type BuildContext,
  type ConventionOptions,
} from "flyck/plugin";
import { parseActivity } from "./activity";
import { WIDGETS, widgetsPlugins } from "./widgets";
export * from "./activity";
export {
  readWidgetDeclaration,
  readWidgetDeclarations,
  scanWidgets,
  syncWidgetTypes,
  widgetTemplate,
  widgetTypes,
  widgetTypesPath,
  widgetsModule,
  widgetsPlugins,
  WIDGETS,
  type WidgetDeclaration,
} from "./widgets";
export default function plugin(context: BuildContext, options?: unknown) {
  parseActivity(options);
  declareOptionKeys(context, "@flyck/activity", { routeOptions: [], rootOptions: [] });
  contributeFooter(context, "@flyck/activity", () => ({
    imports: ['import "@flyck/activity"', 'import "@flyck/activity/register"'],
  }));
  const conventions = (readRouterPluginEntry(context.root) ?? {}) as ConventionOptions;
  return [
    ...widgetsPlugins(context.root, conventions),
    // The widget registry, after the package's registration: each injected import is prepended.
    injectRegistration(context, "@flyck/activity/widgets", { module: WIDGETS }),
    injectRegistration(context, "@flyck/activity"),
  ];
}
