import { defineExtension } from "flyck/kit";
import { registerTasks } from "./registry";

type TaskModules = Parameters<typeof registerTasks>[0];

let configured: TaskModules | undefined;

/**
 * Hands over the task files `@flyck/tasks/plugin` serves. The app's entry calls it before the
 * router is created, and the tasks register when flyck's entry bootstraps its extensions.
 */
export function configureTasks(tasks: TaskModules): void {
  configured = tasks;
}

defineExtension({
  name: "@flyck/tasks",
  bootstrap() {
    if (configured !== undefined) registerTasks(configured);
  },
});
