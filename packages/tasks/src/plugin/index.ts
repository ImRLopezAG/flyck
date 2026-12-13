import type { Plugin } from "rolldown";
import {
  injectRegistration,
  readRouterPluginEntry,
  type BuildContext,
  type ConventionOptions,
  type InjectRegistrationOptions,
} from "flyck/plugin";
import { tasksPlugin } from "./tasks";

export { scanTasks, taskTemplate, tasksModule, tasksPlugin, TASKS, type ScannedTask } from "./tasks";

const PACKAGE = "@flyck/tasks";

/**
 * `@flyck/tasks`'s bundler plugin, listed in app.json as `@flyck/tasks/plugin`. It serves the
 * app's task files, found in flyck/plugin's `tasksDirectory`, and loads them with the package's
 * registration before the router.
 */
export default function flyckTasks(context: BuildContext, options: InjectRegistrationOptions = {}): Plugin[] {
  const conventions = (readRouterPluginEntry(context.root) ?? {}) as ConventionOptions;
  return [
    ...tasksPlugin(context.root, conventions),
    injectRegistration(context, PACKAGE, { ...options, module: `${PACKAGE}/entry` }),
  ];
}
