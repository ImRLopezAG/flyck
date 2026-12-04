import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { scanTasks, tasksModule } from "./tasks";

let root: string;
const file = (path: string) => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), "export const Task = {};\n");
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-tasks-"));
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
});
