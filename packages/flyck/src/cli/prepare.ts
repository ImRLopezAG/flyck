import { spawnSync } from "node:child_process";
import { delimiter, join, relative } from "node:path";
import type { DiscoveredModule } from "./discover";

export interface PrepareArgs {
  /** Report drift without writing anything or running nitro-ui; drift fails. */
  check: boolean;
  /** Sync app.json but skip `nitro-ui prepare`. */
  skipNative: boolean;
  /** Passed through to `nitro-ui prepare`. */
  rest: string[];
}

export function parsePrepareArgs(argv: readonly string[]): PrepareArgs {
  const rest: string[] = [];
  let check = false;
  let skipNative = false;
  for (const arg of argv) {
    if (arg === "--check") check = true;
    else if (arg === "--skip-native") skipNative = true;
    else rest.push(arg);
  }
  return { check, skipNative, rest };
}

/**
 * Runs each package's prepare step (such as `@flyck/device` syncing app.json `modules` from its
 * plugin options and the app's imports), prints what changed, then runs `nitro-ui prepare`, which
 * links the native modules app.json lists. A step error stops before nitro-ui runs.
 */
export function runPrepare(
  root: string,
  modules: readonly DiscoveredModule[],
  args: PrepareArgs,
  run: (command: string, argv: string[]) => number = nitroUi(root),
): number {
  const errors: string[] = [];
  for (const { name, module } of modules) {
    for (const step of module.prepare ?? []) {
      const result = step.run(root, { check: args.check });
      for (const line of result.lines) console.log(`flyck prepare: ${name}: ${line}`);
      for (const path of result.written) console.log(`flyck prepare: wrote ${relative(root, path)}`);
      errors.push(...result.errors.map((error) => `${name}: ${error}`));
    }
  }
  if (errors.length > 0) {
    console.error(`flyck prepare:\n${errors.map((error) => `  error: ${error}`).join("\n")}`);
    return 1;
  }
  if (args.check || args.skipNative) return 0;
  return run("nitro-ui", ["prepare", ...args.rest]);
}

function nitroUi(root: string) {
  return (command: string, argv: string[]) => {
    const PATH = [join(root, "node_modules/.bin"), process.env.PATH ?? ""].join(delimiter);
    const result = spawnSync(command, argv, { cwd: root, stdio: "inherit", env: { ...process.env, PATH } });
    if (result.error) throw result.error;
    return result.status ?? 1;
  };
}
