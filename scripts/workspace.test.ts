import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  closeSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vite-plus/test";
import { admission } from "./workspace";

const script = join(import.meta.dirname, "workspace.ts");
const temp: string[] = [];
afterEach(() => {
  for (const dir of temp.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function setup() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "flyck workspace ")));
  temp.push(dir);
  const root = join(dir, "primary"),
    worker = join(dir, "agent one");
  mkdirSync(join(root, "scripts"), { recursive: true });
  copyFileSync(script, join(root, "scripts/workspace.ts"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@example.org");
  git("config", "user.name", "Test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(root, ".gitignore"), ".env\n.cache\n.nitro/\nnode_modules/\n");
  git("add", ".");
  git("commit", "-qm", "baseline");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("worktree", "add", "-q", "-b", "feature", worker);
  const run = (...args: string[]) =>
    execFileSync("bun", [script, ...args], { cwd: root, encoding: "utf8", stdio: "pipe" });
  const release = () => run("clean", "--apply", "--finished", worker);
  return { root, worker, git, run, release };
}

test("enforces batch size and free-space boundaries before launching", () => {
  expect(admission(2, 2, 100e9)).toBeUndefined();
  expect(admission(2, 3, 500e9)).toMatch(/Four/);
  expect(admission(0, 1, 100e9 - 1)).toMatch(/100 GB/);
});

test("never removes an unmarked checkout, primary or locked checkout", () => {
  const { root, worker, git, run, release } = setup();
  expect(run("clean", "--apply")).toContain("not marked finished");
  expect(() => run("clean", "--apply", "--finished", root)).toThrow();
  git("worktree", "lock", worker);
  expect(() => release()).toThrow();
  expect(existsSync(worker)).toBe(true);
});

test("retains local edits, ignored secrets, unknown ignored files and active files", () => {
  const { worker, run, release } = setup();
  writeFileSync(join(worker, "notes"), "local");
  expect(release()).toContain("local changes");
  rmSync(join(worker, "notes"));
  for (const file of [".env", ".cache", "node_modules/.bun/private.key"]) {
    mkdirSync(join(worker, "node_modules/.bun"), { recursive: true });
    writeFileSync(join(worker, file), "private");
    expect(run("clean", "--apply")).toContain("protected ignored files");
    rmSync(join(worker, file));
  }
  const fd = openSync(join(worker, ".gitignore"), "r");
  try {
    expect(run("clean", "--apply")).toContain("open files");
  } finally {
    closeSync(fd);
  }
  expect(run("clean")).toContain("Would remove");
  expect(existsSync(worker)).toBe(true);
  run("clean", "--apply");
  expect(existsSync(worker)).toBe(false);
});

test("marker expires after new commits and the post-merge hook removes only published work", () => {
  const { root, worker, run, git, release } = setup();
  git("-C", worker, "commit", "--allow-empty", "-qm", "unpublished");
  expect(release()).toContain("not merged");
  git("-C", worker, "commit", "--allow-empty", "-qm", "new revision");
  expect(run("clean", "--apply")).toContain("not marked finished");
  release();
  run("install");
  run("install");
  git("update-ref", "refs/remotes/origin/main", "feature");
  git("merge", "--ff-only", "feature");
  expect(existsSync(worker)).toBe(false);
  expect(git("rev-parse", "feature")).toBe(git("rev-parse", "main"));
  expect(existsSync(root)).toBe(true);
});

test("build cleanup is scoped, dry by default and refuses symlinks and credentials", () => {
  const { root, worker, run } = setup();
  const app = join(root, "packages/examples/demo/.nitro");
  mkdirSync(join(app, "build"), { recursive: true });
  symlinkSync(worker, join(app, "release-build"), "dir");
  writeFileSync(join(app, "build/.env"), "protected");
  expect(run("builds", "--apply")).toContain("Protected");
  expect(readFileSync(join(app, "build/.env"), "utf8")).toBe("protected");
  rmSync(join(app, "build/.env"));
  writeFileSync(join(app, "build/output"), "cache");
  expect(run("builds")).toContain("Would remove");
  expect(existsSync(join(app, "build"))).toBe(true);
  run("builds", "--apply");
  expect(existsSync(join(app, "build"))).toBe(false);
  expect(existsSync(join(app, "release-build"))).toBe(true);
});

test("reports stale records, refuses excess workers and preserves existing hooks", () => {
  const { root, worker, run } = setup();
  const hook = join(root, ".git/hooks/post-merge");
  writeFileSync(hook, "custom");
  expect(() => run("install")).toThrow();
  expect(readFileSync(hook, "utf8")).toBe("custom");
  const check = () => spawnSync("bun", [script, "doctor", "--workers", "4"], { cwd: root, encoding: "utf8" });
  expect(check().status).toBe(1);
  rmSync(worker, { recursive: true });
  expect(check().stderr).toContain("Orphaned Git record");
});

test("linked workers cannot run full builds, and resuming cancels pending cleanup", () => {
  const { root, worker, git, run, release } = setup();
  const guard = (cwd: string) => spawnSync("bun", ["scripts/workspace.ts", "guard"], { cwd, encoding: "utf8" });
  expect(guard(root).status).toBe(0);
  expect(guard(worker).stderr).toContain("focused tests");
  git("-C", worker, "commit", "--allow-empty", "-qm", "pending");
  release();
  execFileSync("bun", [script, "resume"], { cwd: worker });
  git("update-ref", "refs/remotes/origin/main", "feature");
  expect(run("clean", "--apply")).toContain("not marked finished");
});

test("dependency certificates must match the coordinator copy", () => {
  const { root, worker, release } = setup();
  const file = "node_modules/.bun/nitro/fixture.pem";
  for (const dir of [root, worker]) mkdirSync(join(dir, "node_modules/.bun/nitro"), { recursive: true });
  writeFileSync(join(root, file), "fixture");
  writeFileSync(join(worker, file), "secret");
  expect(release()).toContain("protected ignored files");
  writeFileSync(join(worker, file), "fixture");
  expect(release()).toContain("Removing");
});

test("Bun refuses the example build scripts before invoking a native command", () => {
  const { worker } = setup();
  for (const app of ["hello-world", "chat-bench", "list-bench-flyck"]) {
    const relative = join("packages/examples", app);
    const cwd = join(worker, relative);
    mkdirSync(cwd, { recursive: true });
    const { scripts } = JSON.parse(readFileSync(join(import.meta.dirname, "..", relative, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const commands = Object.keys(scripts).filter((k) => /^(test:)?(ios|android)$/.test(k));
    for (const cmd of commands) scripts[cmd] = "echo native-command-ran";
    writeFileSync(join(cwd, "package.json"), JSON.stringify({ scripts }));
    for (const cmd of commands) {
      const result = spawnSync("bun", ["run", cmd], { cwd, encoding: "utf8" });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("focused tests");
      expect(result.stdout).not.toContain("native-command-ran");
    }
  }
});

test("clears Xcode products while retaining a nested SwiftPM checkout", () => {
  const { root, git, run } = setup();
  const derived = join(root, "packages/examples/demo/.nitro/build");
  const dep = join(derived, "SourcePackages/checkouts/demo");
  git("init", "-q", dep);
  writeFileSync(join(dep, "notes"), "retain");
  mkdirSync(join(derived, "Build"));
  writeFileSync(join(derived, "Build/cache"), "output");
  run("builds", "--apply");
  expect(existsSync(join(derived, "Build"))).toBe(false);
  expect(readFileSync(join(dep, "notes"), "utf8")).toBe("retain");
});
