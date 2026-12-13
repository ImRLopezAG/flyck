import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "rolldown";
import {
  checkUniqueIds,
  posixRelative,
  resolveConventions,
  scanSuffixFiles,
  suffixFilesPlugin,
  type ConventionOptions,
} from "flyck/plugin";

export const TASKS = "virtual:flyck/tasks";
const RESOLVED_TASKS = "\0flyck:tasks";
/** A task id: it becomes part of the iOS task identifier and the Android work name. */
const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface ScannedTask {
  id: string;
  file: string;
}

/**
 * The app's tasks, by id: each file directly in the tasks folder (its name without the extension),
 * and each `*.task.ts` under the routes folder (its name without `.task.ts`). Ids are unique across both.
 */
export function scanTasks(root: string, options?: ConventionOptions): ScannedTask[] {
  const paths = resolveConventions(root, options);
  const ignorePrefix = (options as { routeFileIgnorePrefix?: string } | undefined)?.routeFileIgnorePrefix ?? "-";
  const suffixed = existsSync(paths.routesDirectory)
    ? scanSuffixFiles(paths.routesDirectory, "task", ignorePrefix, paths.isIgnored)
    : [];
  const tasks = [...folderTasks(root, paths.tasksDirectory), ...suffixed];
  checkUniqueIds(tasks, "task", root);
  return tasks.sort((a, b) => a.id.localeCompare(b.id));
}

/** The task files directly in the tasks folder, the convention before `*.task.ts`. */
function folderTasks(root: string, directory: string | undefined): ScannedTask[] {
  if (directory === undefined || !existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .filter((entry) => !entry.name.startsWith("-") && !/\.(test|spec)\.tsx?$/.test(entry.name))
    .map((entry) => {
      const id = entry.name.replace(/\.tsx?$/, "");
      if (!TASK_ID.test(id)) {
        throw new Error(
          `${posixRelative(root, join(directory, entry.name))}: a task file name may hold only letters, digits, "_" and "-".`,
        );
      }
      return { id, file: join(directory, entry.name) };
    });
}

/** What an empty `*.task.ts` is filled with while the dev server runs. */
export function taskTemplate(id: string): string {
  return [
    `import { defineTask } from "@flyck/tasks";`,
    ``,
    `/** The "${id}" background task. The OS decides when it runs, no more often than \`every\`. */`,
    `export const Task = defineTask({`,
    `  schedule: { every: "1h" },`,
    `  async run({ signal }) {`,
    `    if (signal.aborted) return;`,
    `  },`,
    `});`,
    ``,
  ].join("\n");
}

/** The module `flyck/entry` reads: every task file's exports, by id. */
export function tasksModule(tasks: readonly ScannedTask[]): string {
  const imports = tasks.map((task, index) => `import * as task${index} from ${JSON.stringify(task.file)};`);
  const entries = tasks.map((task, index) => `${JSON.stringify(task.id)}: task${index}`);
  return [...imports, `export const tasks = { ${entries.join(", ")} };`, ""].join("\n");
}

/**
 * Serves the task registry, regenerated when a task file is added or removed, scaffolds new
 * `*.task.ts` files and checks that each stands alone.
 */
export function tasksPlugin(root: string, options?: ConventionOptions): Plugin[] {
  return [
    registryPlugin(root, options),
    suffixFilesPlugin(root, options ?? {}, { kind: "task", template: taskTemplate }),
  ];
}

function registryPlugin(root: string, options?: ConventionOptions): Plugin {
  const { tasksDirectory: directory, routesDirectory } = resolveConventions(root, options);
  return {
    name: "flyck:tasks",
    resolveId(source) {
      return source === TASKS ? RESOLVED_TASKS : null;
    },
    load(id) {
      if (id !== RESOLVED_TASKS) return null;
      if (directory !== undefined && existsSync(directory)) this.addWatchFile(directory);
      if (existsSync(routesDirectory)) this.addWatchFile(routesDirectory);
      return tasksModule(scanTasks(root, options));
    },
  };
}
