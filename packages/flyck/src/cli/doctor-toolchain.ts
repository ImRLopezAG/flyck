import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { check, type Check } from "./doctor-report";
import { packageFolder } from "./discover";
import { findPackageManager } from "./package-manager";
import { compareVersions, satisfies, versionParts } from "./semver";

export interface CommandResult {
  /** The exit status, or null when the command was killed, such as by the timeout. */
  status: number | null;
  stdout: string;
  stderr: string;
}
/** Runs a command; undefined means it isn't installed. */
export type Exec = (command: string, args: readonly string[]) => Promise<CommandResult | undefined>;

/** Each tool query gets this long, so a hung tool can't stall doctor. */
const COMMAND_TIMEOUT_MS = 5000;

export const execCommand: Exec = (command, args) =>
  new Promise((done) => {
    execFile(
      command,
      args,
      { encoding: "utf8", timeout: COMMAND_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if ((error as NodeJS.ErrnoException | null)?.code === "ENOENT") return done(undefined);
        const code = (error as { code?: unknown } | null)?.code;
        done({ status: error === null ? 0 : typeof code === "number" ? code : null, stdout, stderr });
      },
    );
  });

export type Platform = "ios" | "android";

export interface ToolchainContext {
  root: string;
  exec: Exec;
  env: NodeJS.ProcessEnv;
  /** The host OS, as `process.platform`. */
  os: NodeJS.Platform;
  home: string;
  /** The app platforms to check tools for. */
  platforms: readonly Platform[];
}

const ok = (result: CommandResult | undefined): result is CommandResult => result !== undefined && result.status === 0;
const output = (result: CommandResult | undefined) => `${result?.stdout ?? ""}\n${result?.stderr ?? ""}`;

function show(root: string, path: string, home: string) {
  const fromRoot = relative(root, path);
  if (!fromRoot.startsWith("..") && !isAbsolute(fromRoot)) return fromRoot;
  return home !== "" && path.startsWith(`${home}/`) ? `~/${path.slice(home.length + 1)}` : path;
}

function read(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

function appJson(root: string): { ios?: { project?: string }; android?: { project?: string; module?: string } } {
  try {
    return JSON.parse(readFileSync(join(root, "app.json"), "utf8"));
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------------------------
// iOS
// ---------------------------------------------------------------------------------------------

const SELECT_XCODE = "sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer";

/** The highest `swift-tools-version` among the Swift packages the app links, with the file that sets it. */
export function requiredSwiftTools(root: string): { version: string; source: string } | undefined {
  const files: string[] = [];
  const app = join(root, ".nitro", "app", "Package.swift");
  if (existsSync(app)) files.push(app);
  const native = join(root, ".nitro", "native");
  if (existsSync(native))
    for (const name of readdirSync(native)) {
      const path = join(native, name, "Package.swift");
      if (existsSync(path)) files.push(path);
    }
  let best: { version: string; source: string } | undefined;
  for (const path of files) {
    const version = /swift-tools-version:\s*(\d+(?:\.\d+)*)/.exec(read(path) ?? "")?.[1];
    if (version !== undefined && (best === undefined || compareVersions(version, best.version) > 0))
      best = { version, source: relative(root, path) };
  }
  return best;
}

interface SimulatorRuntime {
  name?: string;
  version?: string;
  platform?: string;
  identifier?: string;
  isAvailable?: boolean;
}

async function iosChecks(context: ToolchainContext): Promise<Check[]> {
  if (context.os !== "darwin")
    return [check("toolchain.xcode", "toolchain", "skip", "Xcode: iOS builds need macOS; skipped on this host.")];
  const { exec } = context;
  const [select, xcodebuild, swift, sdk, runtimes] = await Promise.all([
    exec("xcode-select", ["-p"]),
    exec("xcodebuild", ["-version"]),
    exec("xcrun", ["swift", "-version"]),
    exec("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-version"]),
    exec("xcrun", ["simctl", "list", "runtimes", "--json"]),
  ]);
  const checks: Check[] = [];
  const developer = select?.stdout.trim() ?? "";
  const xcode = /Xcode\s+(\S+)/.exec(xcodebuild?.stdout ?? "")?.[1];
  const build = /Build version\s+(\S+)/.exec(xcodebuild?.stdout ?? "")?.[1];
  if (ok(xcodebuild) && xcode !== undefined) {
    checks.push(
      check(
        "toolchain.xcode",
        "toolchain",
        "pass",
        `Xcode ${xcode}${build === undefined ? "" : ` (${build})`}, selected with xcode-select at ${developer}.`,
      ),
    );
  } else {
    const text = output(xcodebuild);
    const [message, fix] = developer.includes("CommandLineTools")
      ? [`xcode-select points at the Command Line Tools (${developer}), which can't build iOS apps.`, SELECT_XCODE]
      : /license/i.test(text)
        ? ["Xcode is installed, but its license isn't accepted.", "sudo xcodebuild -license accept"]
        : /first launch|runFirstLaunch/i.test(text)
          ? ["Xcode is installed, but hasn't finished its first launch.", "sudo xcodebuild -runFirstLaunch"]
          : ok(select) && xcodebuild !== undefined
            ? [`xcodebuild failed: ${text.trim().split("\n")[0] ?? "no output"}.`, SELECT_XCODE]
            : ["Xcode isn't installed or selected.", `Install Xcode from the App Store, then run ${SELECT_XCODE}`];
    checks.push(check("toolchain.xcode", "toolchain", "fail", message, fix));
    const needs = "needs a working Xcode; fix the line above first.";
    checks.push(check("toolchain.swiftpm", "toolchain", "skip", `SwiftPM: ${needs}`));
    checks.push(check("toolchain.ios-simulator", "toolchain", "skip", `iOS Simulator runtime: ${needs}`));
    return checks;
  }

  // Nitro UI links every iOS native module with SwiftPM: there is no Podfile to install.
  const required = requiredSwiftTools(context.root);
  const swiftVersion = /Swift version\s+(\d+(?:\.\d+)*)/.exec(output(swift))?.[1];
  if (swiftVersion === undefined)
    checks.push(
      check("toolchain.swiftpm", "toolchain", "fail", "SwiftPM: `xcrun swift -version` failed.", SELECT_XCODE),
    );
  else if (required === undefined)
    checks.push(
      check(
        "toolchain.swiftpm",
        "toolchain",
        "pass",
        `SwiftPM with Swift ${swiftVersion}. No linked Package.swift yet to compare against (no .nitro/ folder).`,
      ),
    );
  else if (compareVersions(swiftVersion, required.version) < 0)
    checks.push(
      check(
        "toolchain.swiftpm",
        "toolchain",
        "fail",
        `Swift ${swiftVersion} is older than swift-tools-version ${required.version}, which ${required.source} needs.`,
        `Install an Xcode with Swift ${required.version} or later, then run ${SELECT_XCODE}`,
      ),
    );
  else
    checks.push(
      check(
        "toolchain.swiftpm",
        "toolchain",
        "pass",
        `SwiftPM with Swift ${swiftVersion}, which meets swift-tools-version ${required.version} from ${required.source}. CocoaPods isn't used.`,
      ),
    );

  const sdkVersion = sdk?.stdout.trim();
  let list: SimulatorRuntime[] = [];
  try {
    list = (JSON.parse(runtimes?.stdout ?? "") as { runtimes?: SimulatorRuntime[] }).runtimes ?? [];
  } catch {
    list = [];
  }
  const ios = list.filter(
    (runtime) =>
      runtime.isAvailable !== false &&
      (runtime.platform === "iOS" ||
        runtime.name?.startsWith("iOS ") === true ||
        /\.iOS-/.test(runtime.identifier ?? "")),
  );
  const minor = (version: string | undefined) => (versionParts(version ?? "") ?? []).slice(0, 2).join(".");
  const matching = ios.find((runtime) => sdkVersion !== undefined && minor(runtime.version) === minor(sdkVersion));
  if (!ok(sdk) || sdkVersion === undefined || sdkVersion === "")
    checks.push(
      check(
        "toolchain.ios-simulator",
        "toolchain",
        "fail",
        "Xcode has no iOS Simulator SDK.",
        "xcodebuild -downloadPlatform iOS",
      ),
    );
  else if (matching !== undefined)
    checks.push(
      check(
        "toolchain.ios-simulator",
        "toolchain",
        "pass",
        `iOS Simulator runtime ${matching.version} matches Xcode's iOS ${sdkVersion} SDK.`,
      ),
    );
  else
    checks.push(
      check(
        "toolchain.ios-simulator",
        "toolchain",
        "fail",
        `No iOS ${minor(sdkVersion)} Simulator runtime, which Xcode's iOS ${sdkVersion} SDK builds against${
          ios.length === 0 ? "" : ` (installed: ${ios.map((runtime) => runtime.version).join(", ")})`
        }.`,
        "xcodebuild -downloadPlatform iOS",
      ),
    );
  return checks;
}

// ---------------------------------------------------------------------------------------------
// Android
// ---------------------------------------------------------------------------------------------

export interface Requirement {
  value: string;
  /** The files that ask for it, relative to the app root where possible. */
  sources: string[];
}

export interface AndroidRequirements {
  compileSdk: Requirement[];
  ndk: Requirement[];
  buildTools: Requirement[];
  cmake: Requirement[];
  /** The Java version the sources compile for, which the JDK must reach. */
  java: Requirement[];
  agp?: Requirement;
  gradle?: Requirement;
}

function add(list: Requirement[], value: string | undefined, source: string) {
  if (value === undefined) return;
  const existing = list.find((entry) => entry.value === value);
  if (existing === undefined) list.push({ value, sources: [source] });
  else if (!existing.sources.includes(source)) existing.sources.push(source);
}

/** The Nitro UI runtime's Gradle file: from the last prepare, else resolved through nitro-ui-cli. */
function runtimeGradleFile(root: string): string | undefined {
  const paths = read(join(root, ".nitro", "android", "paths.properties"));
  const fromPrepare = /^runtimeDirectory=(.+)$/m.exec(paths ?? "")?.[1]?.trim();
  const candidates: string[] = [];
  if (fromPrepare !== undefined) candidates.push(fromPrepare);
  const cli = packageFolder(root, "nitro-ui-cli");
  if (cli !== undefined) {
    const runtime = packageFolder(realpathSync(cli), "nitro-ui-runtime");
    if (runtime !== undefined) candidates.push(join(runtime, "android"));
  }
  for (const directory of candidates)
    for (const file of ["build.gradle.kts", "build.gradle"])
      if (existsSync(join(directory, file))) return join(directory, file);
  return undefined;
}

/** What the app's Gradle files and Nitro UI's runtime ask of the SDK and JDK. */
export function androidRequirements(root: string, home = ""): AndroidRequirements {
  const app = appJson(root);
  const project = resolve(root, app.android?.project ?? "android");
  const module = (app.android?.module ?? "app").replace(/^:/, "").replaceAll(":", "/");
  const requirements: AndroidRequirements = { compileSdk: [], ndk: [], buildTools: [], cmake: [], java: [] };
  const files = [
    ...["build.gradle.kts", "build.gradle"].map((file) => join(project, module, file)),
    ...["build.gradle.kts", "build.gradle", "settings.gradle.kts", "settings.gradle"].map((file) =>
      join(project, file),
    ),
  ];
  const runtime = runtimeGradleFile(root);
  if (runtime !== undefined) files.push(runtime);
  for (const path of files) {
    const text = read(path);
    if (text === undefined) continue;
    const source = path === runtime ? `nitro-ui-runtime/android/${path.split("/").pop()}` : show(root, path, home);
    add(requirements.compileSdk, /\bcompileSdk(?:Version)?\s*(?:=|\s)\s*(\d+)/.exec(text)?.[1], source);
    add(requirements.ndk, /\bndkVersion\s*(?:=|\s)\s*["']([^"']+)["']/.exec(text)?.[1], source);
    add(requirements.buildTools, /\bbuildToolsVersion\s*(?:=|\s)\s*["']([^"']+)["']/.exec(text)?.[1], source);
    add(requirements.cmake, /\bcmake\s*\{[^{}]*?\bversion\s*(?:=|\s)\s*["']([^"']+)["']/s.exec(text)?.[1], source);
    const java = [...text.matchAll(/JavaVersion\.VERSION_(?:1_)?(\d+)|jvmToolchain\(\s*(\d+)\s*\)/g)]
      .map((match) => Number(match[1] ?? match[2]))
      .sort((a, b) => b - a)[0];
    add(requirements.java, java === undefined ? undefined : String(java), source);
    const agp =
      /com\.android\.(?:application|library)["']?\)?\s+version\s+["']([^"']+)["']/.exec(text)?.[1] ??
      /com\.android\.tools\.build:gradle:([\d.]+)/.exec(text)?.[1];
    if (agp !== undefined && requirements.agp === undefined) requirements.agp = { value: agp, sources: [source] };
  }
  const wrapper = join(project, "gradle", "wrapper", "gradle-wrapper.properties");
  const gradle = /gradle-(\d+(?:\.\d+)*)-(?:bin|all)\.zip/.exec(read(wrapper) ?? "")?.[1];
  if (gradle !== undefined) requirements.gradle = { value: gradle, sources: [show(root, wrapper, home)] };
  return requirements;
}

/**
 * The newest Java each Gradle release runs on (docs.gradle.org/current/userguide/compatibility.html).
 * A Gradle newer than the last row has no known upper bound here, so it isn't capped.
 */
const gradleJava: [gradle: string, java: number][] = [
  ["7.3", 17],
  ["7.5", 18],
  ["7.6", 19],
  ["8.3", 20],
  ["8.5", 21],
  ["8.8", 22],
  ["8.10", 23],
  ["8.14", 24],
  ["9.1", 25],
];

export function maxJavaForGradle(gradle: string): number | undefined {
  const newest = gradleJava.at(-1)!;
  const [major, minor] = versionParts(gradle) ?? [];
  const [newestMajor, newestMinor] = versionParts(newest[0])!;
  if (major === undefined) return undefined;
  if (major > newestMajor! || (major === newestMajor && (minor ?? 0) > newestMinor!)) return undefined;
  return [...gradleJava].reverse().find(([version]) => compareVersions(gradle, version) >= 0)?.[1];
}

/** AGP 8 and later run only on JDK 17 or later; AGP 7 on 11. */
export function minJavaForAgp(agp: string): number {
  const major = versionParts(agp)?.[0] ?? 0;
  return major >= 8 ? 17 : major >= 7 ? 11 : 8;
}

/** The SDK folder Gradle would use and how it was found. */
export function androidSdk(context: Pick<ToolchainContext, "root" | "env" | "os" | "home">) {
  const fromEnv = context.env.ANDROID_HOME || context.env.ANDROID_SDK_ROOT;
  if (fromEnv) return { path: fromEnv, via: context.env.ANDROID_HOME ? "ANDROID_HOME" : "ANDROID_SDK_ROOT" } as const;
  const app = appJson(context.root);
  const local = read(join(resolve(context.root, app.android?.project ?? "android"), "local.properties"));
  const sdkDir = /^sdk\.dir\s*=\s*(.+)$/m
    .exec(local ?? "")?.[1]
    ?.trim()
    .replace(/\\:/g, ":")
    .replace(/\\\\/g, "\\");
  if (sdkDir !== undefined) return { path: sdkDir, via: "local.properties" } as const;
  const fallback =
    context.os === "darwin"
      ? join(context.home, "Library", "Android", "sdk")
      : context.os === "win32"
        ? join(context.env.LOCALAPPDATA ?? context.home, "Android", "Sdk")
        : join(context.home, "Android", "Sdk");
  return { path: fallback, via: "default" } as const;
}

const sdkmanager = (packages: string) => `sdkmanager "${packages}"`;

function onPath(env: NodeJS.ProcessEnv, name: string) {
  return (env.PATH ?? "").split(delimiter).some((folder) => folder !== "" && existsSync(join(folder, name)));
}

async function androidChecks(context: ToolchainContext): Promise<Check[]> {
  const checks: Check[] = [];
  const { root, home } = context;
  const sdk = androidSdk(context);
  const exportHome =
    context.os === "darwin"
      ? 'export ANDROID_HOME="$HOME/Library/Android/sdk"'
      : 'export ANDROID_HOME="$HOME/Android/Sdk"';
  const present = existsSync(sdk.path);
  if (sdk.via === "ANDROID_HOME" || sdk.via === "ANDROID_SDK_ROOT") {
    checks.push(
      present
        ? check(
            "toolchain.android-sdk",
            "toolchain",
            "pass",
            `Android SDK at ${show(root, sdk.path, home)} (${sdk.via}).`,
          )
        : check(
            "toolchain.android-sdk",
            "toolchain",
            "fail",
            `${sdk.via} points at ${sdk.path}, which doesn't exist.`,
            `Install the SDK with Android Studio, then ${exportHome}`,
          ),
    );
  } else if (sdk.via === "local.properties") {
    checks.push(
      check(
        "toolchain.android-sdk",
        "toolchain",
        present ? "warn" : "fail",
        present
          ? `ANDROID_HOME isn't set; Gradle reads the SDK from local.properties (${show(root, sdk.path, home)}), but other tools won't find it.`
          : `local.properties sets sdk.dir to ${sdk.path}, which doesn't exist, and ANDROID_HOME isn't set.`,
        present ? `export ANDROID_HOME="${sdk.path}"` : exportHome,
      ),
    );
  } else {
    checks.push(
      check(
        "toolchain.android-sdk",
        "toolchain",
        "fail",
        present
          ? `ANDROID_HOME isn't set, so Gradle can't find the SDK at ${show(root, sdk.path, home)}.`
          : "No Android SDK: ANDROID_HOME isn't set and the default location is empty.",
        present ? exportHome : `Install the SDK with Android Studio, then ${exportHome}`,
      ),
    );
  }

  const requirements = androidRequirements(root, home);
  const usable = present;
  const needsSdk = (id: string, label: string) =>
    check(id, "toolchain", "skip", `${label}: needs the Android SDK; fix the line above first.`);
  const sources = (requirement: Requirement) => requirement.sources.join(", ");

  if (usable) {
    const adb = join(sdk.path, "platform-tools", context.os === "win32" ? "adb.exe" : "adb");
    if (!existsSync(adb))
      checks.push(
        check(
          "toolchain.adb",
          "toolchain",
          "fail",
          "The SDK has no platform-tools (adb).",
          sdkmanager("platform-tools"),
        ),
      );
    else if (!onPath(context.env, context.os === "win32" ? "adb.exe" : "adb"))
      checks.push(
        check(
          "toolchain.adb",
          "toolchain",
          "warn",
          "adb isn't on PATH; `nitro-ui android --device` needs it to install the app.",
          'export PATH="$ANDROID_HOME/platform-tools:$PATH"',
        ),
      );
    else checks.push(check("toolchain.adb", "toolchain", "pass", "adb is on PATH."));
  }

  // Platforms
  if (requirements.compileSdk.length === 0)
    checks.push(
      check(
        "toolchain.android-platform",
        "toolchain",
        "skip",
        "Android platform: no compileSdk found in the Gradle files.",
      ),
    );
  for (const requirement of requirements.compileSdk) {
    if (!usable) {
      checks.push(needsSdk("toolchain.android-platform", `Android platform android-${requirement.value}`));
      continue;
    }
    const platforms = join(sdk.path, "platforms");
    const installed =
      existsSync(platforms) &&
      readdirSync(platforms).some(
        (name) => name === `android-${requirement.value}` || name.startsWith(`android-${requirement.value}.`),
      );
    checks.push(
      installed
        ? check(
            "toolchain.android-platform",
            "toolchain",
            "pass",
            `Android platform android-${requirement.value} (compileSdk in ${sources(requirement)}).`,
          )
        : check(
            "toolchain.android-platform",
            "toolchain",
            "fail",
            `Android platform android-${requirement.value} isn't installed; compileSdk in ${sources(requirement)} needs it.`,
            sdkmanager(`platforms;android-${requirement.value}`),
          ),
    );
  }

  // Build tools
  const buildToolsFolder = join(sdk.path, "build-tools");
  const buildTools =
    usable && existsSync(buildToolsFolder) ? readdirSync(buildToolsFolder).sort(compareVersions).reverse() : [];
  if (!usable) checks.push(needsSdk("toolchain.android-build-tools", "Android build-tools"));
  else if (requirements.buildTools.length > 0)
    for (const requirement of requirements.buildTools)
      checks.push(
        buildTools.includes(requirement.value)
          ? check(
              "toolchain.android-build-tools",
              "toolchain",
              "pass",
              `Android build-tools ${requirement.value} (${sources(requirement)}).`,
            )
          : check(
              "toolchain.android-build-tools",
              "toolchain",
              "fail",
              `Android build-tools ${requirement.value} isn't installed; buildToolsVersion in ${sources(requirement)} needs it.`,
              sdkmanager(`build-tools;${requirement.value}`),
            ),
      );
  else {
    const compileSdk = requirements.compileSdk[0]?.value ?? "36";
    checks.push(
      buildTools.length > 0
        ? check(
            "toolchain.android-build-tools",
            "toolchain",
            "pass",
            `Android build-tools ${buildTools.join(", ")} (no buildToolsVersion is set, so the Android Gradle plugin picks its default).`,
          )
        : check(
            "toolchain.android-build-tools",
            "toolchain",
            "fail",
            "No Android build-tools are installed.",
            sdkmanager(`build-tools;${compileSdk}.0.0`),
          ),
    );
  }

  // NDK and CMake, which Nitro UI's runtime pins.
  for (const [id, label, folder, list, what] of [
    ["toolchain.android-ndk", "NDK", "ndk", requirements.ndk, "ndkVersion"],
    ["toolchain.android-cmake", "CMake", "cmake", requirements.cmake, "the CMake version"],
  ] as const) {
    if (list.length === 0)
      checks.push(check(id, "toolchain", "skip", `${label}: no version found in the Gradle files.`));
    for (const requirement of list) {
      if (!usable) {
        checks.push(needsSdk(id, `${label} ${requirement.value}`));
        continue;
      }
      checks.push(
        existsSync(join(sdk.path, folder, requirement.value))
          ? check(id, "toolchain", "pass", `${label} ${requirement.value} (${what} in ${sources(requirement)}).`)
          : check(
              id,
              "toolchain",
              "fail",
              `${label} ${requirement.value} isn't installed; ${what} in ${sources(requirement)} needs it.`,
              sdkmanager(`${folder};${requirement.value}`),
            ),
      );
    }
  }

  checks.push(await jdkCheck(context, requirements));
  return checks;
}

/** The java binary Gradle runs: org.gradle.java.home, else JAVA_HOME, else PATH. */
function javaBinary(context: ToolchainContext): { command: string; via: string } {
  const app = appJson(context.root);
  const properties = read(join(resolve(context.root, app.android?.project ?? "android"), "gradle.properties"));
  const gradleHome = /^org\.gradle\.java\.home\s*=\s*(.+)$/m.exec(properties ?? "")?.[1]?.trim();
  const java = context.os === "win32" ? "java.exe" : "java";
  if (gradleHome) return { command: join(gradleHome, "bin", java), via: "org.gradle.java.home" };
  if (context.env.JAVA_HOME) return { command: join(context.env.JAVA_HOME, "bin", java), via: "JAVA_HOME" };
  return { command: "java", via: "PATH" };
}

export function javaMajor(text: string): number | undefined {
  const version = /version\s+"([^"]+)"/.exec(text)?.[1];
  if (version === undefined) return undefined;
  const parts = versionParts(version) ?? [];
  return parts[0] === 1 ? parts[1] : parts[0];
}

async function jdkCheck(context: ToolchainContext, requirements: AndroidRequirements): Promise<Check> {
  const minimum = Math.max(
    ...requirements.java.map((requirement) => Number(requirement.value)),
    requirements.agp === undefined ? 17 : minJavaForAgp(requirements.agp.value),
  );
  const maximum = requirements.gradle === undefined ? undefined : maxJavaForGradle(requirements.gradle.value);
  const fix =
    context.os === "darwin"
      ? `Install JDK ${minimum} (such as Zulu ${minimum}), then export JAVA_HOME="$(/usr/libexec/java_home -v ${minimum})"`
      : `Install JDK ${minimum}, then export JAVA_HOME=<its folder>`;
  const range = `${minimum}${maximum === undefined ? " or later" : `–${maximum}`}`;
  const why = [
    requirements.agp === undefined ? undefined : `Android Gradle plugin ${requirements.agp.value}`,
    requirements.gradle === undefined ? undefined : `Gradle ${requirements.gradle.value}`,
  ]
    .filter((part) => part !== undefined)
    .join(" and ");
  const java = javaBinary(context);
  const result = await context.exec(java.command, ["-version"]);
  const major = javaMajor(output(result));
  if (result === undefined || major === undefined)
    return check(
      "toolchain.jdk",
      "toolchain",
      "fail",
      java.via === "PATH"
        ? "No JDK: JAVA_HOME isn't set and `java` isn't on PATH."
        : `No JDK at ${java.command} (${java.via}).`,
      fix,
    );
  const version = /version\s+"([^"]+)"/.exec(output(result))?.[1] ?? String(major);
  if (major < minimum)
    return check(
      "toolchain.jdk",
      "toolchain",
      "fail",
      `JDK ${version} (${java.via}) is older than ${minimum}, which ${why || "the build"} needs.`,
      fix,
    );
  if (maximum !== undefined && major > maximum)
    return check(
      "toolchain.jdk",
      "toolchain",
      "fail",
      `JDK ${version} (${java.via}) is newer than Gradle ${requirements.gradle!.value} runs on (up to ${maximum}).`,
      fix,
    );
  return check(
    "toolchain.jdk",
    "toolchain",
    "pass",
    `JDK ${version} (${java.via}); ${why || "the build"} ${why.includes(" and ") ? "accept" : "accepts"} ${range}.`,
  );
}

// ---------------------------------------------------------------------------------------------
// Bun and Node
// ---------------------------------------------------------------------------------------------

function installFix(name: string, version: string) {
  if (name === "bun") return `curl -fsSL https://bun.sh/install | bash -s "bun-v${version}"`;
  if (name === "npm") return `npm install -g npm@${version}`;
  return `corepack enable && corepack prepare ${name}@${version} --activate`;
}

async function managerCheck(context: ToolchainContext): Promise<Check> {
  const manager = findPackageManager(context.root);
  const result = await context.exec(manager.name, ["--version"]);
  const installed = ok(result) ? result.stdout.trim().split("\n")[0]!.trim() : undefined;
  const label = manager.name === "bun" ? "Bun" : manager.name;
  const id = "toolchain.package-manager";
  if (manager.version === undefined)
    return installed === undefined
      ? check(id, "toolchain", "fail", `${label} isn't installed.`, installFix(manager.name, "latest"))
      : check(id, "toolchain", "pass", `${label} ${installed}. package.json pins no packageManager version.`);
  const source = show(context.root, manager.manifest!, context.home);
  const pin = `${manager.name}@${manager.version} (packageManager in ${source})`;
  if (installed === undefined)
    return check(
      id,
      "toolchain",
      "fail",
      `${label} isn't installed; the repo pins ${pin}.`,
      installFix(manager.name, manager.version),
    );
  const order = compareVersions(installed, manager.version);
  if (order === 0) return check(id, "toolchain", "pass", `${label} ${installed} matches ${pin}.`);
  return check(
    id,
    "toolchain",
    order < 0 ? "fail" : "warn",
    `${label} ${installed} is ${order < 0 ? "older" : "newer"} than ${pin}.`,
    installFix(manager.name, manager.version),
  );
}

/** The Node version the repo pins: .nvmrc or .node-version, else engines.node, from the app up. */
export function nodePin(root: string): { range: string; source: string } | undefined {
  for (let folder = root; ; folder = dirname(folder)) {
    for (const file of [".nvmrc", ".node-version"]) {
      const text = read(join(folder, file))?.trim();
      if (text) return { range: text.replace(/^v/, ""), source: join(folder, file) };
    }
    const engines = (() => {
      try {
        return (JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { engines?: { node?: string } })
          .engines?.node;
      } catch {
        return undefined;
      }
    })();
    if (engines) return { range: engines, source: join(folder, "package.json") };
    if (existsSync(join(folder, ".git")) || dirname(folder) === folder) return undefined;
  }
}

async function nodeCheck(context: ToolchainContext): Promise<Check> {
  const result = await context.exec("node", ["--version"]);
  const installed = ok(result) ? result.stdout.trim().replace(/^v/, "") : undefined;
  const pin = nodePin(context.root);
  const id = "toolchain.node";
  if (installed === undefined)
    return check(
      id,
      "toolchain",
      "warn",
      "Node isn't on PATH; the flyck CLI runs on Node.",
      "Install Node from https://nodejs.org",
    );
  if (pin === undefined) return check(id, "toolchain", "pass", `Node ${installed}. The repo pins no Node version.`);
  const source = show(context.root, pin.source, context.home);
  const lts = versionParts(pin.range)?.[0];
  return satisfies(installed, pin.range)
    ? check(id, "toolchain", "pass", `Node ${installed} satisfies ${pin.range} (${source}).`)
    : check(
        id,
        "toolchain",
        "warn",
        `Node ${installed} doesn't satisfy ${pin.range} (${source}).`,
        lts === undefined ? `Install a Node that satisfies ${pin.range}` : `nvm install ${lts}`,
      );
}

/** Tool checks for each platform plus the package manager and Node, run concurrently. */
export async function doctorToolchain(context: ToolchainContext): Promise<Check[]> {
  const groups = await Promise.all([
    context.platforms.includes("ios") ? iosChecks(context) : Promise.resolve([]),
    context.platforms.includes("android") ? androidChecks(context) : Promise.resolve([]),
    managerCheck(context).then((entry) => [entry]),
    nodeCheck(context).then((entry) => [entry]),
  ]);
  return groups.flat();
}
