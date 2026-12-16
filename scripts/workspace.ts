import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const GB = 1_000_000_000;
export function admission(count: number, requested: number, free: number) {
  if (count + requested > 4) return "Four isolated worktrees maximum. Share a checkout or finish a batch first.";
  if (free < 100 * GB) return "Less than 100 GB free. Reclaim space before launching workers.";
  return undefined;
}

function run(cwd: string, command: string, ...args: string[]) {
  return execFileSync(command, args, { cwd, encoding: "utf8", maxBuffer: 128 * 1024 * 1024 });
}
const git = (cwd: string, ...args: string[]) => run(cwd, "git", ...args);
function trees(root: string) {
  return git(root, "worktree", "list", "--porcelain", "-z")
    .split("\0\0")
    .filter(Boolean)
    .map((record, index) => {
      const fields = record.split("\0");
      const get = (key: string) => fields.find((f) => f.startsWith(key + " "))?.slice(key.length + 1) ?? "";
      return {
        path: get("worktree"),
        head: get("HEAD"),
        branch: get("branch"),
        primary: index === 0,
        locked: fields.some((f) => /^locked( |$)/.test(f)),
        stale: fields.some((f) => /^prunable( |$)/.test(f)) || !existsSync(get("worktree")),
      };
    });
}
type Tree = ReturnType<typeof trees>[number];
const identity = (t: Tree) => JSON.stringify([t.path, t.branch, t.head]);
const marker = (t: Tree) => join(git(t.path, "rev-parse", "--absolute-git-dir").trim(), "flyck-finished");
function finished(t: Tree) {
  const file = marker(t);
  return existsSync(file) && readFileSync(file, "utf8") === identity(t);
}
function busy(path: string) {
  // A missing process inspector must never authorize deletion.
  const files = run("/", "lsof", "-nP", "-F0n").split("\0");
  return files.some((f) => f === "n" + path || f.startsWith("n" + path + "/"));
}

const outputs = [
  ".nitro/build",
  ".nitro/release-build",
  ".nitro/android/cxx",
  ".nitro/android/runtime-build",
  ".nitro/android/apks",
  "android/app/build",
  "android/build",
  "android/app/.cxx",
  "android/.gradle",
  "android/.kotlin",
  "ios/build",
  "dist/release",
  // SwiftPM can leave nested checkouts under SourcePackages. Reclaim compiled
  // products even when the enclosing DerivedData directory must be retained.
  ...[".nitro/build", ".nitro/release-build", "ios/build"].flatMap((base) =>
    ["Build", "ModuleCache.noindex", "Index.noindex", "CompilationCache.noindex", "SDKStatCaches.noindex"].map(
      (dir) => base + "/" + dir,
    ),
  ),
];
const sensitive =
  /(^|\/)(\.env(\..*)?|\.release|\.ssh|\.aws|\.npmrc|\.netrc|\.git|local\.properties|credentials.*|.*\.(pem|key|jks|keystore|p12|p8|mobileprovision))($|\/)/i;
function ignored(root: string, path = ".") {
  return git(root, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--", path)
    .split("\0")
    .filter(Boolean);
}
function generated(path: string, root: string, worker: string) {
  // Nitro bundles test keys. Only accept an identical dependency file in the coordinator checkout.
  if (path.endsWith("/")) return false;
  if (sensitive.test(path)) {
    if (!path.startsWith("node_modules/.bun/") || !/\.(pem|key|keystore)$/i.test(path)) return false;
    const original = join(root, path);
    const copy = join(worker, path);
    return (
      existsSync(original) &&
      realpathSync(original) === original &&
      realpathSync(copy) === copy &&
      readFileSync(original).equals(readFileSync(copy))
    );
  }
  const example = /^packages\/examples\/[^/]+\/(.+)$/.exec(path)?.[1] ?? "";
  if (outputs.some((out) => example.startsWith(out + "/"))) return true;
  if (/^packages\/db\/vendor\/(cpp|libs)$/.test(path)) return true;
  if (example.startsWith("Modules/TextMetrics/nitrogen/generated/")) return true;

  return (
    /(^|\/)(node_modules|\.turbo|\.astro|\.tanstack|dist|coverage)\//.test(path) ||
    /^packages\/examples\/[^/]+\/(\.nitro\/|\.flyck\/(devtools-url|\.gitignore)|src\/generated\/)/.test(path) ||
    /\.(gen\.ts|tsbuildinfo)$/.test(path)
  );
}
function cleanBuilds(root: string, apply: boolean) {
  const examples = join(root, "packages/examples");
  if (!existsSync(examples)) return;
  for (const app of readdirSync(examples, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    const planned: string[] = [];
    for (const out of outputs) {
      const rel = "packages/examples/" + app.name + "/" + out;
      const path = join(root, rel);
      if (planned.some((parent) => path.startsWith(parent + "/")) || !existsSync(path) || realpathSync(path) !== path)
        continue;
      if (
        spawnSync("git", ["check-ignore", "-q", "--", rel + "/"], { cwd: root }).status !== 0 ||
        git(root, "ls-files", "-z", "--", rel) ||
        git(root, "ls-files", "-z", "--others", "--exclude-standard", "--", rel) ||
        ignored(root, rel).some((f) => sensitive.test(f) || f.endsWith("/")) ||
        busy(join(examples, app.name))
      ) {
        console.log("Protected", rel);
        continue;
      }
      planned.push(path);
      console.log(apply ? "Removing" : "Would remove", rel);
      if (apply) rmSync(path, { recursive: true });
    }
  }
}

function blocked(root: string, t: Tree) {
  if (t.primary || t.path === root || t.locked || !t.branch || t.branch === "refs/heads/main" || t.stale)
    return "protected";
  if (!finished(t)) return "not marked finished";
  if (spawnSync("git", ["merge-base", "--is-ancestor", t.head, "refs/remotes/origin/main"], { cwd: root }).status !== 0)
    return "not merged into origin/main";
  if (git(t.path, "status", "--porcelain", "-z", "--untracked-files=all", "--ignore-submodules=none"))
    return "local changes";
  const dir = git(t.path, "rev-parse", "--absolute-git-dir").trim();
  if (
    ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "sequencer", "index.lock"].some(
      (f) => existsSync(join(dir, f)),
    )
  )
    return "Git operation";
  const unknown = ignored(t.path).find((p) => !generated(p, root, t.path));
  if (unknown) return "protected ignored files";
  if (busy(t.path)) return "open files";
  if (git(t.path, "rev-parse", "HEAD").trim() !== t.head || git(t.path, "symbolic-ref", "HEAD").trim() !== t.branch)
    return "checkout changed";
  return undefined;
}

function install(root: string) {
  if (spawnSync("git", ["config", "--get", "core.hooksPath"], { cwd: root }).status !== 1)
    throw new Error("Custom hooks path. Keep existing hooks and run workspace:clean manually.");
  const file = resolve(root, git(root, "rev-parse", "--git-path", "hooks/post-merge").trim());
  const hook = `#!/bin/sh
# Flyck workspace cleanup, installed by bun run workspace:install
[ "$(git branch --show-current)" = main ] || exit 0
[ -f scripts/workspace.ts ] || exit 0
unset $(git rev-parse --local-env-vars)
bun scripts/workspace.ts clean --apply || echo 'Flyck workspace cleanup needs attention' >&2
`;
  if (!existsSync(file)) writeFileSync(file, hook, { flag: "wx", mode: 0o755 });
  else if (readFileSync(file, "utf8") !== hook) throw new Error("Existing post-merge hook preserved");
  console.log("Installed", file);
}

// Archives in size checks do not have Git metadata. CI also uses detached primary checkouts.
export function guardBuild() {
  const root = resolve(import.meta.dirname, "..");
  if (!existsSync(join(root, ".git"))) return;
  const [dir, common] = git(root, "rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir")
    .trim()
    .split("\n");
  if (dir !== common && git(root, "branch", "--show-current").trim() !== "main")
    throw new Error("Full builds and device runs belong on main. Run focused tests in linked worktrees.");
}
function main([command, ...args]: string[]) {
  if (command === "guard" && !args.length) return guardBuild();
  const root = realpathSync(git(process.cwd(), "rev-parse", "--show-toplevel").trim());
  const apply = args[0] === "--apply";
  if (apply) args.shift();
  if (command === "install" && !args.length && !apply) return install(root);
  if (command === "builds" && !args.length) return cleanBuilds(root, apply);
  const all = trees(root);
  if (command === "clean" && apply && all[0]?.path !== root)
    throw new Error("Apply worktree cleanup from the primary checkout");
  if (command === "resume" && !args.length && !apply) {
    const current = all.find((t) => t.path === root);
    if (!current || current.primary) throw new Error("Run resume in the linked worktree");
    rmSync(marker(current), { force: true });
    return;
  }
  if (command === "clean") {
    if (args.length) {
      if (!apply || args.length !== 2 || args[0] !== "--finished" || !args[1])
        throw new Error("Use --apply --finished <checkout-path>");
      const path = realpathSync(args[1]);
      const t = all.find((w) => w.path === path);
      if (!t || t.primary || t.path === root || !t.branch || t.locked || t.stale || t.branch === "refs/heads/main")
        throw new Error("Cannot release this checkout");
      writeFileSync(marker(t), identity(t));
    }
    for (const t of all) {
      const reason = blocked(root, t);
      if (reason) {
        console.log("Keep", t.path, reason);
        continue;
      }
      console.log(apply ? "Removing" : "Would remove", t.path);
      if (apply) git(root, "worktree", "remove", "--", t.path);
    }
    return;
  }
  if (
    apply ||
    (command !== "status" && command !== "doctor") ||
    (args.length &&
      (command !== "doctor" || args.length !== 2 || args[0] !== "--workers" || !/^[1-4]$/.test(args[1] ?? "")))
  )
    throw new Error("Expected status or doctor [--workers 1..4]");
  const fs = statfsSync(root);
  const free = fs.bavail * fs.bsize;
  console.log((free / GB).toFixed(1), "GB free");
  let count = 0;
  for (const t of all) {
    if (t.stale) {
      console.warn("Orphaned Git record", t.path);
      continue;
    }
    const bytes = Number.parseInt(run(root, "du", "-sk", t.path), 10) * 1024;
    if (!t.primary) count++;
    console.log(
      (bytes / GB).toFixed(2),
      "GB",
      t.branch || "detached",
      t.path,
      t.locked ? "locked" : t.primary ? "primary" : finished(t) ? "finished" : "retained",
    );
    if (!t.primary && bytes > 5 * GB) console.warn("Over 5 GB", t.path);
  }
  const issue = admission(count, Number(args[1] ?? 0), free);
  if (command === "doctor" && issue) {
    console.error(issue);
    process.exitCode = 1;
  }
}
if (import.meta.main) main(process.argv.slice(2));
