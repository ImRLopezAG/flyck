import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "rolldown";

export const TASKS = "virtual:nitro-router/tasks";
const RESOLVED_TASKS = "\0nitro-router:tasks";
const TASKS_DIRECTORY = "src/tasks";
/** A task id: it becomes part of the iOS task identifier and the Android work name. */
const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface ScannedTask {
  id: string;
  file: string;
}

/** The task files directly in `src/tasks/`, by id: each file's name without its extension. */
export function scanTasks(root: string): ScannedTask[] {
  const directory = join(root, TASKS_DIRECTORY);
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .filter((entry) => !entry.name.startsWith("-") && !/\.(test|spec)\.tsx?$/.test(entry.name))
    .map((entry) => {
      const id = entry.name.replace(/\.tsx?$/, "");
      if (!TASK_ID.test(id)) {
        throw new Error(`src/tasks/${entry.name}: a task file name may hold only letters, digits, "_" and "-".`);
      }
      return { id, file: join(directory, entry.name) };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The module `nitro-router/entry` reads: every task file's exports, by id. */
export function tasksModule(tasks: readonly ScannedTask[]): string {
  const imports = tasks.map((task, index) => `import * as task${index} from ${JSON.stringify(task.file)};`);
  const entries = tasks.map((task, index) => `${JSON.stringify(task.id)}: task${index}`);
  return [...imports, `export const tasks = { ${entries.join(", ")} };`, ""].join("\n");
}

/** Serves the task registry, regenerated when a file is added to or removed from `src/tasks/`. */
export function tasksPlugin(root: string): Plugin {
  const directory = join(root, TASKS_DIRECTORY);
  return {
    name: "nitro-router:tasks",
    resolveId(source) {
      return source === TASKS ? RESOLVED_TASKS : null;
    },
    load(id) {
      if (id !== RESOLVED_TASKS) return null;
      if (existsSync(directory)) this.addWatchFile(directory);
      return tasksModule(scanTasks(root));
    },
  };
}
