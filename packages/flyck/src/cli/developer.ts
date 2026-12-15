import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { packageFolder, readManifest } from "./discover";
import { expectedNativeModules, preparedNativeModules, lastNativeBuilds } from "./doctor-native";
import { check, type Check } from "./doctor-report";
import { size, sizeUsage } from "./size";

const platformFlag = "[--platform ios|android]";
export const developerHelp = {
  ai: "<command>    Read-only MCP server, project context, routes, diagnostics and docs search.",
  analyze: "[artifact]    Analyze the newest release or a specified archive.",
  benchmark: `${platformFlag} [--runs 3]    Time repeated release bundles on this host.`,
  profile: `${platformFlag}    Capture a Bun CPU profile of release bundling on this host.`,
  inspect: "    List installed and prepared native modules and local builds.",
  test: "--devices <id,id,...> --platform ios|android    Run Nitro UI tests on each named device.",
  optimize: `${platformFlag}    Build an optimized Hermes release bundle.`,
};
type Command = keyof typeof developerHelp;

function nitro(root: string) {
  const folder = packageFolder(root, "nitro-ui-cli");
  const manifest = folder
    ? (JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { bin?: string | Record<string, string> })
    : undefined;
  const bin = typeof manifest?.bin === "string" ? manifest.bin : manifest?.bin?.["nitro-ui"];
  if (!folder || !bin || !existsSync(join(folder, bin)))
    throw new Error(
      "Install nitro-ui-cli in this app at the same version as nitro-ui-core, then restore dependencies.",
    );
  return join(folder, bin);
}

export function compatibility(root: string, platforms: readonly string[]): Check[] {
  const checks: Check[] = [];
  const names = new Map<string, string>();
  for (const { directory, label } of expectedNativeModules(root)) {
    const config = JSON.parse(readFileSync(join(directory, "nitro.json"), "utf8")) as {
      apple?: { moduleName?: string };
      android?: { cxxLibName?: string };
    };
    for (const platform of platforms) {
      const name = platform === "ios" ? config.apple?.moduleName : config.android?.cxxLibName;
      const key = `${platform}/${name}`;
      const other = names.get(key);
      if (!name?.trim() || other)
        checks.push(
          check(
            "native.compatibility",
            "native build",
            "fail",
            other ? `${label} and ${other} both declare ${key}.` : `${label} lacks a ${platform} native module name.`,
            `Set a unique ${platform === "ios" ? "apple.moduleName" : "android.cxxLibName"} in ${label}/nitro.json, then prepare and rebuild.`,
          ),
        );
      else names.set(key, label);
    }
  }
  if (!checks.length)
    checks.push(
      check(
        "native.compatibility",
        "native build",
        names.size ? "pass" : "skip",
        names.size
          ? "Native module names are present and unique for the selected platforms."
          : "No app native modules found.",
      ),
    );
  return checks;
}

export function developer(root: string, command: Command, argv: readonly string[]) {
  if (command === "ai") return import("./ai").then(({ ai }) => ai(root, argv));
  const usage =
    command === "analyze"
      ? sizeUsage.replace("flyck size", "flyck analyze")
      : `Usage: flyck ${command} ${developerHelp[command]}\nUse --json for CI. Bundle commands default to ios and write to dist/flyck/.`;
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage);
    return 0;
  }
  if (command === "analyze") return size(root, argv);
  const { values, tokens } = parseArgs({
    args: [...argv],
    tokens: true,
    options: {
      json: { type: "boolean" },
      ...(command === "inspect" ? {} : { platform: { type: "string" } }),
      ...(command === "benchmark" ? { runs: { type: "string" } } : {}),
      ...(command === "test" ? { devices: { type: "string" } } : {}),
    },
  });
  const flags = tokens.flatMap((t) => (t.kind === "option" ? [t.name] : []));
  if (new Set(flags).size !== flags.length) throw new Error(`Duplicate option. ${usage}`);
  const platform = values.platform ?? (command === "test" ? undefined : "ios");
  if (platform !== "ios" && platform !== "android") throw new Error(`Specify --platform ios or android. ${usage}`);
  const runs = String(values.runs ?? "3");
  if (!/^(?:[1-9]|[1-9]\d|100)$/.test(runs)) throw new Error("--runs must be an integer from 1 to 100.");
  const devices = String(values.devices ?? "")
    .split(",")
    .map((id) => id.trim());
  if (
    command === "test" &&
    (devices.some((id) => !id || id.startsWith("-")) || new Set(devices).size !== devices.length)
  )
    throw new Error(`Specify distinct device IDs. ${usage}`);
  if (!existsSync(join(root, "package.json")))
    throw new Error("Run flyck from the app directory containing package.json.");
  const report = (data: object) => {
    console.log(JSON.stringify({ command, ...data }, null, values.json ? undefined : 2));
    return 0;
  };
  if (command === "inspect")
    return report({
      version: readManifest(root).version,
      expected: expectedNativeModules(root),
      prepared: preparedNativeModules(root) ?? null,
      builds: lastNativeBuilds(root),
    });
  const cli = nitro(root);
  function run(args: string[], profile?: string) {
    const result = spawnSync(
      "bun",
      [
        ...(profile ? ["--cpu-prof", `--cpu-prof-dir=${profile}`, "--cpu-prof-name=bundle.cpuprofile"] : []),
        cli,
        ...args,
      ],
      { cwd: root, encoding: "utf8", stdio: values.json ? "ignore" : "inherit" },
    );
    if (result.error)
      throw new Error(`Could not run Bun. Check your Bun installation and PATH. ${result.error.message}`);
    if (result.status !== 0)
      throw new Error(
        `nitro-ui ${args[0]} failed (${result.signal ?? result.status}). ${values.json ? "Run without --json for local diagnostics." : "Check the tool output above."}`,
      );
  }
  if (command === "test") {
    for (const id of devices) run(["test", "--platform", platform, "--device", id]);
    return report({ platform, devices });
  }
  const parent = join(root, "dist", "flyck");
  mkdirSync(parent, { recursive: true });
  const directory = mkdtempSync(join(parent, `${command}-${platform}-`));
  const durationsMs: number[] = [];
  let output = "";
  for (let i = 0; i < (command === "benchmark" ? Number(runs) : 1); i++) {
    output = join(directory, `bundle-${i + 1}.hbc`);
    const start = performance.now();
    run(
      ["bundle", "--release", "--platform", platform, "--output", output],
      command === "profile" ? directory : undefined,
    );
    durationsMs.push(performance.now() - start);
    if (!existsSync(output) || !statSync(output).size)
      throw new Error(`No release bundle at ${output}. Check nitro-ui-cli bundle support.`);
  }
  const profile = command === "profile" ? join(directory, "bundle.cpuprofile") : undefined;
  if (profile && (!existsSync(profile) || !statSync(profile).size))
    throw new Error("Bun produced no CPU profile. Upgrade Bun for --cpu-prof support.");
  const sorted = [...durationsMs].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return report({
    platform,
    output,
    bytes: statSync(output).size,
    profile,
    durationsMs,
    medianMs: (sorted[middle]! + sorted[Math.floor((sorted.length - 1) / 2)]!) / 2,
  });
}
