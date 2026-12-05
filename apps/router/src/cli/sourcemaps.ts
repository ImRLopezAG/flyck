import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import remapping from "@jridgewell/remapping";
/** Compose Hermes bytecode offsets through the bundler map to original application sources. */
export function composeHermesMap(bytecodeMap: string, javascriptMap: string) {
  const bytecode = JSON.parse(bytecodeMap);
  const javascript = JSON.parse(javascriptMap);
  return remapping([bytecode, javascript], () => null).toString();
}
export function runSourcemaps(
  argv: readonly string[],
  run = (args: string[]) => {
    const result = spawnSync("sentry-cli", args, { stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`sentry-cli exited with ${result.status}`);
  },
) {
  if (argv[0] !== "upload")
    throw new Error(
      "Usage: nitro-router sourcemaps upload --release NAME [--dist BUILD] [--bundle FILE] [--dsym PATH] [--symbols PATH]",
    );
  const values = new Map<string, string[]>();
  for (let index = 1; index < argv.length; index += 2) {
    const key = argv[index]!;
    const value = argv[index + 1];
    if (!["--release", "--dist", "--bundle", "--dsym", "--symbols"].includes(key) || !value)
      throw new Error(`Invalid sourcemaps argument: ${key}`);
    values.set(key, [...(values.get(key) ?? []), value]);
  }
  const release = values.get("--release")?.[0];
  if (!release)
    throw new Error("sourcemaps upload requires --release matching both native and JS telemetry configuration.");
  const bundles = values.get("--bundle") ?? [];
  if (new Set(bundles.map((file) => basename(file))).size !== bundles.length)
    throw new Error("Bundle filenames must be unique within one upload.");
  const symbols = [...(values.get("--dsym") ?? []), ...(values.get("--symbols") ?? [])];
  if (!bundles.length && !symbols.length) throw new Error("Supply --bundle, --dsym or --symbols.");
  // Validate all inputs before any upload. Credentials remain in sentry-cli's environment/config.
  for (const file of [...bundles, ...symbols])
    if (!existsSync(resolve(file))) throw new Error(`Missing upload input: ${file}`);
  for (const file of bundles)
    for (const suffix of [".hbc.map", ".js.map", ".js"])
      if (!existsSync(file + suffix))
        throw new Error(
          `Missing ${file + suffix}. Enable sourceMaps in the telemetry plugin. Static-Hermes JS maps are not yet supported; upload native symbols separately.`,
        );
  const directory = mkdtempSync(join(tmpdir(), "nitro-sourcemaps-"));
  try {
    for (const file of bundles) {
      const name = basename(file);
      const javascript = readFileSync(file + ".js", "utf8")
        .replace(/^[ \t]*\/\/[#@]\s*sourceMappingURL=.*$/gm, "")
        .trimEnd();
      writeFileSync(join(directory, name), `${javascript}\n//# sourceMappingURL=${encodeURIComponent(name)}.map\n`);
      const map = JSON.parse(
        composeHermesMap(readFileSync(file + ".hbc.map", "utf8"), readFileSync(file + ".js.map", "utf8")),
      );
      map.file = name;
      writeFileSync(join(directory, name + ".map"), JSON.stringify(map));
    }
    if (bundles.length) {
      const extensions = [...new Set([...bundles.map((file) => extname(file).slice(1)), "map"])];
      run([
        "sourcemaps",
        "upload",
        "--no-rewrite",
        "--release",
        release,
        "--url-prefix",
        "app:///",
        ...(values.get("--dist")?.[0] ? ["--dist", values.get("--dist")![0]!] : []),
        ...extensions.flatMap((extension) => ["--ext", extension]),
        directory,
      ]);
    }
    if (symbols.length) run(["debug-files", "upload", ...symbols.map((file) => resolve(file))]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  return 0;
}
