import { describe, expect, test } from "vite-plus/test";
import { installApp } from "./install";

describe("installApp", () => {
  test("a failed install says how to resume in the created folder", () => {
    const calls: string[] = [];
    const run = (_cwd: string, command: string, args: string[]) => {
      calls.push([command, ...args].join(" "));
      if (args[0] === "install") throw new Error("`bun install` failed.");
    };
    expect(() => installApp("/abs/my-app", "my-app", "bun", ["bunx"], run)).toThrow(
      /`bun install` failed\.[\s\S]*resume with:\n  cd my-app\n  bun install\n  bunx flyck setup$/,
    );
    expect(calls).toEqual(["bun install"]);
  });

  test("a failed setup gives the same resume commands", () => {
    const run = (_cwd: string, _command: string, args: string[]) => {
      if (args.includes("setup")) throw new Error("setup failed");
    };
    expect(() => installApp("/abs/a", "a", "npm", ["npx"], run)).toThrow(/cd a\n  npm install\n  npx flyck setup$/);
  });
});
