import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { scanTasks, taskTemplate, tasksModule } from "./tasks";

let root: string;
const file = (path: string) => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), "export const Task = {};\n");
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-tasks-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("task discovery", () => {
  test("finds each task file by name, skipping tests, ignored files and folders", () => {
    file("src/tasks/sync.ts");
    file("src/tasks/cleanup.tsx");
    file("src/tasks/sync.test.ts");
    file("src/tasks/-helpers.ts");
    file("src/tasks/nested/deep.ts");
    expect(scanTasks(root).map((task) => task.id)).toEqual(["cleanup", "sync"]);
  });

  test("an app without src/tasks has no tasks", () => {
    expect(scanTasks(root)).toEqual([]);
  });

  test("rejects a file name that cannot be a task id", () => {
    file("src/tasks/sync now.ts");
    expect(() => scanTasks(root)).toThrow(/sync now/);
  });

  test("the generated module maps each id to its file's exports", () => {
    file("src/tasks/sync.ts");
    const code = tasksModule(scanTasks(root));
    expect(code).toContain(`import * as task0 from ${JSON.stringify(join(root, "src/tasks/sync.ts"))};`);
    expect(code).toContain(`export const tasks = { "sync": task0 };`);
  });

  test("finds *.task.ts files under the routes folder, beside src/tasks", () => {
    file("src/tasks/cleanup.ts");
    file("src/app/orders/sync-orders.task.ts");
    file("src/app/orders/modules/helper.task.ts");
    file("src/app/orders/index.tsx");
    const options = { routesDirectory: "app", routeFileIgnorePattern: "(^|/)(modules|__tests__)(/|$)" };
    expect(scanTasks(root, options)).toEqual([
      { id: "cleanup", file: join(root, "src/tasks/cleanup.ts") },
      { id: "sync-orders", file: join(root, "src/app/orders/sync-orders.task.ts") },
    ]);
  });

  test("ids are unique across src/tasks and *.task.ts", () => {
    file("src/tasks/sync.ts");
    file("src/routes/settings/sync.task.ts");
    expect(() => scanTasks(root)).toThrow(
      'Two tasks have the id "sync": src/tasks/sync.ts and src/routes/settings/sync.task.ts',
    );
  });

  test("the template declares a task", () => {
    expect(taskTemplate("sync-orders")).toContain(`export const Task = defineTask({`);
    expect(taskTemplate("sync-orders")).toContain(`import { defineTask } from "@flyck/tasks";`);
  });
});
