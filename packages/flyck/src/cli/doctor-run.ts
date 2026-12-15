import { doctorUpgrade } from "./upgrade";
import { compatibility } from "./developer";
import { homedir } from "node:os";
import { doctorCapabilities } from "./capabilities";
import { doctorConventions } from "./conventions";
import { doctorEntry, doctorPlugins, doctorUsageStrings } from "./doctor-app";
import { doctorNativeBuild } from "./doctor-native";
import { check, exitCode, formatChecks, jsonChecks, type Check, type CheckGroup } from "./doctor-report";
import { doctorToolchain, execCommand, type Exec, type Platform } from "./doctor-toolchain";
import { doctorLockstep, doctorNitroVersions, doctorPatches } from "./doctor-versions";
import { contributedLinking, type DiscoveredModule } from "./discover";
import type { SetupOptions } from "./entries";
import { doctorLinking } from "./linking";
import { findPackageManager, managerCommands } from "./package-manager";
import { doctorSubscribers } from "./subscribers";
import { missingPublicDirectory } from "../plugin/public";

export interface DoctorArgs {
  deep?: boolean;
  json: boolean;
  platforms: Platform[];
  toolchain: boolean;
}

export const doctorUsage = `Usage: flyck doctor [--deep] [--json] [--platform ios|android] [--skip-toolchain]

Options:
  --deep             Check native module names and collisions for selected platforms.
  --json             Print the report as JSON, for CI.
  --platform <name>  Check the toolchain for one platform only (ios or android). Repeatable.
  --skip-toolchain   Check only the project: native build, versions, app config and native files.`;

export function parseDoctorArgs(argv: readonly string[]): DoctorArgs {
  const args: DoctorArgs = { json: false, platforms: [], toolchain: true };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]!;
    if (arg === "--json") args.json = true;
    else if (arg === "--deep") args.deep = true;
    else if (arg === "--skip-toolchain") args.toolchain = false;
    else if (arg === "--platform") {
      const value = argv[++index];
      if (value !== "ios" && value !== "android")
        throw new Error(`flyck doctor: --platform takes ios or android.\n${doctorUsage}`);
      if (!args.platforms.includes(value)) args.platforms.push(value);
    } else throw new Error(`flyck doctor: unknown argument "${arg}".\n${doctorUsage}`);
  }
  if (args.platforms.length === 0) args.platforms = ["ios", "android"];
  return args;
}

export interface DoctorEnvironment {
  exec: Exec;
  env: NodeJS.ProcessEnv;
  os: NodeJS.Platform;
  home: string;
}

const defaultEnvironment = (): DoctorEnvironment => ({
  exec: execCommand,
  env: process.env,
  os: process.platform,
  home: homedir(),
});

/** Runs a check group; an exception becomes one failed line instead of ending the run. */
function guarded(id: string, group: CheckGroup, run: () => Check[]): Check[] {
  try {
    return run();
  } catch (error) {
    return [
      check(id, group, "fail", `This check could not run: ${error instanceof Error ? error.message : String(error)}`),
    ];
  }
}

/**
 * The native-file checks doctor always ran: linking, subscribers and each package's own check,
 * against the app.json options. Package checks may print warnings themselves, so their output is
 * captured and reported as warnings.
 */
function nativeFileChecks(
  root: string,
  options: SetupOptions,
  modules: readonly DiscoveredModule[],
  setup: string,
): Check[] {
  const captured: string[] = [];
  const log = console.log;
  console.log = (...parts: unknown[]) => captured.push(parts.map(String).join(" "));
  let problems: string[];
  try {
    problems = [
      ...doctorSubscribers(root),
      ...doctorLinking(root, contributedLinking(root, options.linking, modules)),
      ...modules.flatMap(({ module }) => (module.doctor ?? []).flatMap((run) => run(root, options))),
    ];
  } finally {
    console.log = log;
  }
  const checks = problems.map((problem) => check("files.drift", "native files", "fail", problem, setup));
  for (const line of captured)
    checks.push(check("files.warning", "native files", "warn", line.replace(/^flyck doctor: warning: /, "")));
  for (const warning of doctorConventions(root, options))
    checks.push(check("files.conventions", "native files", "warn", warning));
  if (problems.length === 0)
    checks.unshift(check("files.drift", "native files", "pass", "The native files match app.json."));
  return checks;
}

/** Every doctor check, in report order. */
export async function runDoctorChecks(
  root: string,
  args: DoctorArgs,
  modules: readonly DiscoveredModule[],
  readOptions: () => SetupOptions,
  environment: DoctorEnvironment = defaultEnvironment(),
): Promise<Check[]> {
  const { exec } = managerCommands(findPackageManager(root).name);
  const setup = `${exec} flyck setup`;
  // Tools run concurrently with the file checks, which are synchronous.
  const toolchain = args.toolchain
    ? doctorToolchain({ root, platforms: args.platforms, ...environment })
    : Promise.resolve<Check[]>([]);

  const checks: Check[] = [];
  checks.push(...guarded("native.stale", "native build", () => doctorNativeBuild(root, modules)));
  if (args.deep)
    checks.push(...guarded("native.compatibility", "native build", () => compatibility(root, args.platforms)));
  checks.push(...guarded("versions.flyck", "versions", () => doctorLockstep(root)));
  checks.push(...guarded("versions.upgrade", "versions", () => doctorUpgrade(root)));
  checks.push(...guarded("versions.nitro-ui", "versions", () => doctorNitroVersions(root)));
  checks.push(...guarded("versions.patches", "versions", () => doctorPatches(root)));
  const unsupported = doctorCapabilities(root);
  // Missing Nitro UI support degrades a feature; it isn't drift, so it only warns.
  if (unsupported.length > 0)
    checks.push(
      check(
        "versions.capabilities",
        "versions",
        "warn",
        `The installed Nitro UI lacks ${unsupported.length} Flyck features (decided by version, since doctor can't load native code):`,
        undefined,
        unsupported,
      ),
    );
  checks.push(...guarded("app.plugin-installed", "app config", () => doctorPlugins(root, modules)));
  checks.push(...guarded("app.entry", "app config", () => doctorEntry(root)));
  checks.push(...guarded("app.usage-strings", "app config", () => doctorUsageStrings(root)));

  const missingPublic = missingPublicDirectory(root);
  if (missingPublic !== undefined) checks.push(check("files.public", "native files", "fail", missingPublic, setup));
  else
    checks.push(...guarded("files.drift", "native files", () => nativeFileChecks(root, readOptions(), modules, setup)));

  return [...(await toolchain), ...checks];
}

/** `flyck doctor`: prints the report and returns the exit code, 1 when any check fails. */
export async function doctor(
  root: string,
  argv: readonly string[],
  modules: readonly DiscoveredModule[],
  readOptions: () => SetupOptions,
  environment?: DoctorEnvironment,
): Promise<number> {
  const args = parseDoctorArgs(argv);
  const checks = await runDoctorChecks(root, args, modules, readOptions, environment);
  console.log(args.json ? jsonChecks(checks) : formatChecks(checks));
  return exitCode(checks);
}
