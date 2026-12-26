#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { createApp } from "./create";
import { directoryCommand, installApp, setupCommands } from "./install";

const USAGE = `Usage: create-flyck <directory> [options]

  --name <name>            App name (default: the folder's name)
  --bundle-id <id>         iOS bundle id; the Android id swaps "-" for "_" (default: com.example.<name>)
  --no-install             Don't install dependencies or run \`flyck setup\`
  --spec <pkg>=<range>     Use another range for a dependency, e.g. flyck=file:../flyck.tgz (repeatable)
  -h, --help               Show this help

Features are separate packages: add one with \`bunx flyck add <name>\`, for example \`bunx flyck add db\`.`;

function parse(argv: readonly string[]) {
  const options: {
    directory?: string;
    name?: string;
    bundleId?: string;
    install: boolean;
    specs: Record<string, string>;
  } = {
    install: true,
    specs: {},
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = () => {
      const next = argv[++i];
      if (next === undefined || next.startsWith("-")) throw new Error(`${arg} needs a value.\n\n${USAGE}`);
      return next;
    };
    if (arg === "--name") options.name = value();
    else if (arg === "--bundle-id") options.bundleId = value();
    else if (arg === "--no-install") options.install = false;
    else if (arg === "--spec") {
      const [pkg, ...range] = value().split("=");
      if (pkg === undefined || pkg === "" || range.length === 0) throw new Error(`--spec needs <package>=<range>.`);
      options.specs[pkg] = range.join("=");
    } else if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}.\n\n${USAGE}`);
    else if (options.directory === undefined) options.directory = arg;
    else throw new Error(`Unexpected argument ${arg}.\n\n${USAGE}`);
  }
  return options;
}

/** The package manager that launched the starter (`bun create`, `npm create`, …), else bun. */
function packageManager(): string {
  const agent = process.env.npm_config_user_agent ?? "";
  for (const name of ["bun", "pnpm", "yarn", "npm"]) if (agent.startsWith(`${name}/`)) return name;
  return "bun";
}

function run(cwd: string, command: string, args: string[]) {
  // On Windows the package managers are .cmd shims, which only a shell runs.
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) throw new Error(`\`${[command, ...args].join(" ")}\` failed.`);
}

/** The route tree is written by the bundler's first run; bundle once so the editor and `tsc` see it. */
function generateRouteTree(root: string, exec: readonly string[]) {
  const scratch = mkdtempSync(join(tmpdir(), "create-flyck-"));
  try {
    const [command, ...prefix] = exec;
    const result = spawnSync(
      command!,
      [...prefix, "nitro-ui", "bundle", "--platform", "ios", "--output", join(scratch, "bundle.js")],
      {
        cwd: root,
        stdio: "ignore",
        shell: process.platform === "win32",
      },
    );
    if (result.status !== 0)
      console.warn("Couldn't generate src/routeTree.gen.ts; it is written the first time the app bundles.");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function main(argv: readonly string[]): number {
  if (argv.includes("-h") || argv.includes("--help")) {
    console.log(USAGE);
    return 0;
  }
  const options = parse(argv);
  if (options.directory === undefined) throw new Error(`Say where to create the app.\n\n${USAGE}`);
  const app = createApp({ ...options, directory: options.directory });
  const where = relative(process.cwd(), app.root) || ".";
  console.log(`Created ${app.name} (${app.bundleId}) in ${where}.`);
  const manager = packageManager();
  const exec =
    manager === "bun" ? ["bunx"] : manager === "pnpm" ? ["pnpm", "exec"] : manager === "yarn" ? ["yarn"] : ["npx"];
  if (options.install) {
    installApp(app.root, where, manager, exec, run);
    generateRouteTree(app.root, exec);
    console.log(`\nDone. Next:\n  ${directoryCommand(where)}\n  ${manager} run ios      # or: ${manager} run android`);
  } else {
    console.log(
      `\nNext:\n  ${setupCommands(where, manager, exec).join("\n  ")}\n  ${manager} run ios      # or: ${manager} run android`,
    );
  }
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
