import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { check, type Check } from "./doctor-report";
import { directDependencies, packageFolder, readManifest, type DiscoveredModule } from "./discover";
import { findPackageManager, managerCommands } from "./package-manager";

/**
 * Nitro UI's own native packages. `nitro-ui prepare` links them as the framework, never as app
 * modules (nitro-ui-cli's `nativePackages`).
 */
const FRAMEWORK_PACKAGES = new Set([
  "nitro-hermes",
  "nitro-ui-layout",
  "nitro-ui-core",
  "nitro-ui-dev",
  "nitro-networking",
  "nitro-ui-renderer",
  "nitro-ui-navigation",
  "nitro-ui-runtime",
]);

export interface NativeModuleSource {
  /** The package name, or the app.json `modules` path for a configured module. */
  label: string;
  /** The real folder that holds nitro.json. */
  directory: string;
}

const real = (path: string) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** Folders matching a pattern such as `Modules/*`, where `*` matches one path segment. */
function expand(root: string, pattern: string): string[] {
  let folders = [root];
  for (const segment of pattern.split("/").filter((part) => part !== "" && part !== ".")) {
    if (!segment.includes("*")) {
      folders = folders.map((folder) => join(folder, segment));
      continue;
    }
    const matcher = new RegExp(`^${segment.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}$`);
    folders = folders.flatMap((folder) => {
      try {
        return readdirSync(folder, { withFileTypes: true })
          .filter((entry) => (entry.isDirectory() || entry.isSymbolicLink()) && matcher.test(entry.name))
          .map((entry) => join(folder, entry.name));
      } catch {
        return [];
      }
    });
  }
  return folders;
}

/**
 * The native modules `nitro-ui prepare` links for this app, found the way it finds them: direct
 * dependencies whose nitro.json has `"environment": "bare"`, and folders matching app.json `modules`
 * (default `Modules/*`) that hold a nitro.json.
 */
export function expectedNativeModules(root: string): NativeModuleSource[] {
  const modules = new Map<string, NativeModuleSource>();
  for (const name of Object.keys(directDependencies(readManifest(root))).sort()) {
    if (FRAMEWORK_PACKAGES.has(name)) continue;
    const folder = packageFolder(root, name);
    if (folder === undefined) continue;
    const config = readJson<{ environment?: string }>(join(folder, "nitro.json"));
    if (config?.environment !== "bare") continue;
    modules.set(real(folder), { label: name, directory: real(folder) });
  }
  const app = readJson<{ modules?: unknown }>(join(root, "app.json"));
  const patterns = Array.isArray(app?.modules)
    ? app.modules.filter((entry): entry is string => typeof entry === "string")
    : ["Modules/*"];
  for (const pattern of patterns)
    for (const folder of expand(root, pattern)) {
      if (!existsSync(join(folder, "nitro.json"))) continue;
      const label = pattern.includes("node_modules/")
        ? relative(root, folder)
            .split(sep)
            .join("/")
            .replace(/^.*node_modules\//, "")
        : relative(root, folder).split(sep).join("/");
      modules.set(real(folder), { label, directory: real(folder) });
    }
  return [...modules.values()];
}

export interface PreparedState {
  /** Real folders of the modules the last `nitro-ui prepare` linked. */
  modules: string[];
  /** When the linked set last changed: nitro-ui rewrites the file only when it differs. */
  changedAt: number;
  path: string;
}

/** What the last `nitro-ui prepare` linked, from `.nitro/android/packages.json`, which it writes for both platforms. */
export function preparedNativeModules(root: string): PreparedState | undefined {
  const path = join(root, ".nitro", "android", "packages.json");
  const contents = readJson<{ modules?: { directory?: string }[] }>(path);
  if (contents === undefined) return undefined;
  return {
    modules: (contents.modules ?? []).flatMap((module) => (module.directory ? [real(module.directory)] : [])),
    changedAt: statSync(path).mtimeMs,
    path,
  };
}

export interface NativeBuild {
  platform: "ios" | "android";
  path: string;
  builtAt: number;
}

function newestEntry(folder: string): number {
  let newest = 0;
  try {
    for (const name of readdirSync(folder)) newest = Math.max(newest, statSync(join(folder, name)).mtimeMs);
  } catch {
    // An unreadable folder counts as no build.
  }
  return newest;
}

/**
 * The last local builds `nitro-ui ios` and `nitro-ui android` made: the simulator app under
 * `.nitro/build` and the APK `.nitro/android/apks/<variant>.json` records. Builds made in Xcode or
 * Android Studio land elsewhere and aren't seen.
 */
export function lastNativeBuilds(root: string): NativeBuild[] {
  const builds: NativeBuild[] = [];
  const products = join(root, ".nitro", "build", "Build", "Products");
  if (existsSync(products)) {
    let newest: NativeBuild | undefined;
    for (const configuration of readdirSync(products)) {
      const folder = join(products, configuration);
      if (!statSync(folder).isDirectory()) continue;
      for (const app of readdirSync(folder).filter((name) => name.endsWith(".app"))) {
        const builtAt = newestEntry(join(folder, app));
        if (newest === undefined || builtAt > newest.builtAt)
          newest = { platform: "ios", path: join(folder, app), builtAt };
      }
    }
    if (newest !== undefined) builds.push(newest);
  }
  const apks = join(root, ".nitro", "android", "apks");
  if (existsSync(apks)) {
    let newest: NativeBuild | undefined;
    for (const file of readdirSync(apks).filter((name) => name.endsWith(".json"))) {
      const record = readJson<{ elements?: { outputFile?: string }[] }>(join(apks, file));
      const apk = record?.elements?.[0]?.outputFile;
      const path = apk !== undefined && existsSync(apk) ? apk : join(apks, file);
      const builtAt = statSync(path).mtimeMs;
      if (newest === undefined || builtAt > newest.builtAt) newest = { platform: "android", path, builtAt };
    }
    if (newest !== undefined) builds.push(newest);
  }
  return builds;
}

/** The commands that relink native modules and rebuild, as this app runs them. */
export function rebuildCommands(root: string) {
  const { exec, run } = managerCommands(findPackageManager(root).name);
  const scripts = readJson<{ scripts?: Record<string, string> }>(join(root, "package.json"))?.scripts ?? {};
  const script = (platform: "ios" | "android", device: string) =>
    new RegExp(`^nitro-ui\\s+${platform}\\b`).test(scripts[platform] ?? "")
      ? run(platform, `--device ${device}`)
      : `${exec} nitro-ui ${platform} --device ${device}`;
  return {
    prepare: `${exec} flyck prepare`,
    ios: script("ios", "<simulator UDID>"),
    android: script("android", "<adb serial>"),
  };
}

const list = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * Whether the native build still matches the packages the JS needs: every installed package that
 * ships native code is linked by the last `nitro-ui prepare`, and the last local build is newer than
 * the last change to that set. Also runs each package's `flyck prepare` step in check mode.
 */
export function doctorNativeBuild(root: string, modules: readonly DiscoveredModule[] = []): Check[] {
  const checks: Check[] = [];
  const commands = rebuildCommands(root);
  const rebuild = `${commands.prepare}, then rebuild: ${commands.ios} (or ${commands.android})`;

  const errors: string[] = [];
  for (const { name, module } of modules)
    for (const step of module.prepare ?? []) {
      try {
        errors.push(...step.run(root, { check: true }).errors.map((error) => `${name}: ${error}`));
      } catch (error) {
        errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  if (errors.length > 0)
    checks.push(
      check(
        "native.prepare",
        "native build",
        "fail",
        `app.json modules are out of date: ${errors.join("; ")}`,
        rebuild,
      ),
    );

  const expected = expectedNativeModules(root);
  const prepared = preparedNativeModules(root);
  if (prepared === undefined) {
    checks.push(
      check(
        "native.stale",
        "native build",
        expected.length === 0 ? "pass" : "warn",
        expected.length === 0
          ? "No package ships native code, and nothing has been prepared yet."
          : `Native modules haven't been linked yet (no .nitro/android/packages.json): ${list(expected.map((module) => module.label))}.`,
        `${commands.prepare}`,
      ),
    );
    return checks;
  }
  const linked = new Set(prepared.modules);
  const missing = expected.filter((module) => !linked.has(module.directory));
  const known = new Set(expected.map((module) => module.directory));
  const extra = prepared.modules.filter((directory) => !known.has(directory));
  if (missing.length > 0)
    checks.push(
      check(
        "native.stale",
        "native build",
        "fail",
        `Native build is stale: ${list(missing.map((module) => module.label))} ${
          missing.length === 1 ? "ships" : "ship"
        } native code that the last \`nitro-ui prepare\` didn't link, so the app fails when the JS reaches ${
          missing.length === 1 ? "it" : "them"
        }.`,
        rebuild,
      ),
    );
  else if (extra.length > 0)
    checks.push(
      check(
        "native.stale",
        "native build",
        "warn",
        `Native build is stale: it still links ${list(extra.map((directory) => relative(root, directory) || directory))}, which the app no longer depends on.`,
        rebuild,
      ),
    );
  else
    checks.push(
      check(
        "native.stale",
        "native build",
        "pass",
        expected.length === 0
          ? "No installed package ships native code beyond Nitro UI's own."
          : `The last \`nitro-ui prepare\` linked every package that ships native code (${expected.length}).`,
      ),
    );

  const builds = lastNativeBuilds(root);
  if (builds.length === 0)
    checks.push(
      check(
        "native.build-age",
        "native build",
        "skip",
        "No local build under .nitro/ to compare (builds from Xcode or Android Studio live elsewhere).",
      ),
    );
  for (const build of builds) {
    const command = build.platform === "ios" ? commands.ios : commands.android;
    checks.push(
      build.builtAt + 1000 < prepared.changedAt
        ? check(
            `native.build-age.${build.platform}`,
            "native build",
            "fail",
            `Native build is stale: the last ${build.platform} build (${relative(root, build.path)}) predates the last change to the linked native modules.`,
            command,
          )
        : check(
            `native.build-age.${build.platform}`,
            "native build",
            "pass",
            `The last ${build.platform} build is newer than the last change to the linked native modules.`,
          ),
    );
  }
  return checks;
}
