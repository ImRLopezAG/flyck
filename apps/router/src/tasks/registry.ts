import { loadHybrid } from "../native/hybrid";
import type { BackgroundTasks, NativeTaskSchedule } from "../specs/BackgroundTasks.nitro";
import { intervalSeconds, type TaskDefinition } from "./defineTask";
import { startTaskDispatch, type NativeTaskHost, type TaskRun } from "./dispatch";

/** The native background task module, as the registry uses it. */
export interface NativeBackgroundTasks extends NativeTaskHost {
  schedule(taskId: string, schedule: NativeTaskSchedule): boolean;
  beginFinish(onExpire: () => void): string;
  endFinish(token: string): void;
}

let loaded: NativeBackgroundTasks | undefined | null = null;

/** The native module, or undefined when the app's native project lacks it. */
export function nativeBackgroundTasks(): NativeBackgroundTasks | undefined {
  if (loaded === null) loaded = loadHybrid<BackgroundTasks>("BackgroundTasks");
  return loaded;
}

const isTask = (value: unknown): value is TaskDefinition =>
  typeof value === "object" &&
  value !== null &&
  "schedule" in value &&
  typeof (value as TaskDefinition).run === "function";

/**
 * Runs the tasks in `src/tasks/` when the OS starts them, and asks the OS to schedule each one.
 * `nitro-router/entry` calls it with the plugin's task registry while the bundle evaluates, so
 * a background launch with no window finds the handlers in place.
 */
export function registerTasks(
  modules: Readonly<Record<string, { Task?: unknown }>>,
  native: NativeBackgroundTasks | undefined = nativeBackgroundTasks(),
) {
  if (native === undefined) return;
  const runs = new Map<string, TaskRun>();
  const tasks: [string, TaskDefinition][] = [];
  for (const [taskId, module] of Object.entries(modules)) {
    if (!isTask(module.Task)) {
      console.warn(`nitro-router: src/tasks/${taskId} does not export \`Task = defineTask(...)\`.`);
      continue;
    }
    runs.set(taskId, module.Task.run);
    tasks.push([taskId, module.Task]);
  }
  startTaskDispatch(runs, native);
  for (const [taskId, { schedule }] of tasks) {
    const listed = native.schedule(taskId, {
      intervalSeconds: intervalSeconds(schedule.every),
      network: schedule.network ?? "none",
      charging: schedule.charging ?? false,
    });
    if (!listed)
      console.warn(`nitro-router: background task "${taskId}" is not set up natively; run nitro-router setup.`);
  }
}
