import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vite-plus/test";
import { installApp, setupCommands } from "./install";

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

describe("setupCommands", () => {
  test("the cd line enters the folder as named, whatever characters it holds", () => {
    const parent = realpathSync(mkdtempSync(join(tmpdir(), "flyck-cd-")));
    try {
      for (const folder of ["my$HOME-app", "a`b", "it's", "my app", "plain"]) {
        mkdirSync(join(parent, folder));
        const [cd] = setupCommands(folder, "bun", ["bunx"]);
        const entered = execFileSync("/bin/sh", ["-c", `${cd} && pwd`], { cwd: parent, encoding: "utf8" });
        expect(entered.trim()).toBe(join(parent, folder));
      }
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  test("a plain folder stays unquoted", () => {
    expect(setupCommands("plain", "bun", ["bunx"])[0]).toBe("cd plain");
  });

  test.each([
    ["apps\\foo", "cd apps\\foo"],
    ["apps\\my app", 'cd "apps\\my app"'],
    ["apps\\one&two", 'cd "apps\\one&two"'],
  ])("formats the Windows directory command for %s", (where, expected) => {
    expect(setupCommands(where, "bun", ["bunx"], "win32")[0]).toBe(expected);
  });

  test.each([
    "100%PATH%",
    "apps\\wow!PATH!",
    "a`b",
    "my $(whoami)",
    "$HOME-app",
    "app[1]",
    "a\u201d; echo hi; \u201cb",
    "a\u201e b",
  ])("names a Windows folder that no quoting keeps literal in both shells, without a command: %s", (where) => {
    const [line, ...rest] = setupCommands(where, "bun", ["bunx"], "win32");
    expect(line).toBe(`Open this folder in your terminal: ${where}`);
    expect(rest).toEqual(["bun install", "bunx flyck setup"]);
  });

  test.each(["C:\\Users\\me\\my app", "it's", "a^b", "(old) app", "caf\u00e9"])(
    "keeps the quoted Windows command for %s",
    (where) => {
      expect(setupCommands(where, "bun", ["bunx"], "win32")[0]).toBe(`cd "${where}"`);
    },
  );

  test("prefixes a leading hyphen in a POSIX directory command", () => {
    expect(setupCommands("-app", "bun", ["bunx"], "linux")[0]).toBe("cd ./-app");
  });
});

test("the CLI quotes the directory command after successful setup", async () => {
  const folder = "my $(app)";
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const argv = process.argv;
  const exitCode = process.exitCode;
  vi.doMock("./create", () => ({
    createApp: () => ({ root: join(process.cwd(), folder), name: "MyApp", bundleId: "com.example.myapp" }),
  }));
  vi.doMock("node:child_process", () => ({ spawnSync: () => ({ status: 0 }) }));
  try {
    process.argv = [...argv.slice(0, 2), folder];
    await import("./cli");
    const expected =
      process.platform === "win32" ? "\n  Open this folder in your terminal: my $(app)\n" : "\n  cd 'my $(app)'\n";
    expect(log.mock.calls.at(-1)?.[0]).toContain(expected);
  } finally {
    process.argv = argv;
    process.exitCode = exitCode;
    vi.doUnmock("./create");
    vi.doUnmock("node:child_process");
    log.mockRestore();
  }
});
