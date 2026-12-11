import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";

const usage =
  "Usage: flyck sourcemaps upload --release NAME [--dist BUILD] [--bundle FILE [--map FILE]] [--dsym PATH] [--symbols PATH]";

/**
 * Uploads Release Hermes source maps and native symbols through `sentry-cli`.
 *
 * Nitro UI writes one map per Release bytecode file. It maps bytecode offsets straight to the
 * original sources and carries their content: on iOS `main.hbc.map` in Xcode's `DERIVED_FILE_DIR`,
 * on Android `.nitro/android/runtime-build/generated/nitroUI/sourcemaps/<variant>/main.hbc.map`.
 * Each `--bundle` takes the next `--map`, or `FILE.map` when no `--map` is given.
 */
export function runSourcemaps(
  argv: readonly string[],
  run = (args: string[]) => {
    const result = spawnSync("sentry-cli", args, { stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`sentry-cli exited with ${result.status}`);
  },
) {
  if (argv[0] !== "upload") throw new Error(usage);
  const values = new Map<string, string[]>();
  for (let index = 1; index < argv.length; index += 2) {
    const key = argv[index]!;
    const value = argv[index + 1];
    if (!["--release", "--dist", "--bundle", "--map", "--dsym", "--symbols"].includes(key) || !value)
      throw new Error(`Invalid sourcemaps argument: ${key}`);
    values.set(key, [...(values.get(key) ?? []), value]);
  }
  const release = values.get("--release")?.[0];
  if (!release)
    throw new Error("sourcemaps upload requires --release matching both native and JS telemetry configuration.");
  const bundles = values.get("--bundle") ?? [];
  if (new Set(bundles.map((file) => basename(file))).size !== bundles.length)
    throw new Error("Bundle filenames must be unique within one upload.");
  const explicitMaps = values.get("--map");
  if (explicitMaps !== undefined && explicitMaps.length !== bundles.length)
    throw new Error("Pass one --map per --bundle, in the same order, or none to use FILE.map.");
  const maps = explicitMaps ?? bundles.map((file) => file + ".map");
  const symbols = [...(values.get("--dsym") ?? []), ...(values.get("--symbols") ?? [])];
  if (!bundles.length && !symbols.length) throw new Error("Supply --bundle, --dsym or --symbols.");
  // Validate all inputs before any upload. Credentials remain in sentry-cli's environment/config.
  for (const file of [...bundles, ...symbols])
    if (!existsSync(resolve(file))) throw new Error(`Missing upload input: ${file}`);
  for (const file of maps)
    if (!existsSync(resolve(file)))
      throw new Error(
        `Missing source map ${file}. Release builds write it outside the app bundle; pass its path with --map.`,
      );
  const directory = mkdtempSync(join(tmpdir(), "nitro-sourcemaps-"));
  try {
    bundles.forEach((file, index) => {
      const name = basename(file);
      // Sentry finds a frame's map through the artifact named like the frame's file. The bytecode
      // itself is useless to it, so that artifact only points at the map.
      writeFileSync(join(directory, name), `//# sourceMappingURL=${encodeURIComponent(name)}.map\n`);
      const map = JSON.parse(readFileSync(maps[index]!, "utf8"));
      map.file = name;
      writeFileSync(join(directory, name + ".map"), JSON.stringify(map));
    });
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
