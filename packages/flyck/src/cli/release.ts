import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { formatReport, measure } from "./size";

export type Platform = "ios" | "android";
export type Bump = "patch" | "minor" | "major";
/** Xcode's export methods. The legacy names map to the current ones. */
export type ExportMethod = "app-store-connect" | "release-testing" | "debugging" | "enterprise";

export type ReleaseArgs = {
  platform: Platform | undefined;
  bump: Bump | undefined;
  buildNumber: number | undefined;
  unsigned: boolean;
  apk: boolean;
  dryRun: boolean;
  eas: boolean;
  teamId: string | undefined;
  exportMethod: ExportMethod | undefined;
  /** Android ABIs to build, comma separated. */
  abis: string;
  /** Android: trim the runtime library's exports and dead code. */
  slimNative: boolean;
  /** Print the `flyck size` breakdown of the artifact. */
  reportSize: boolean;
};

export const releaseUsage = `Usage: flyck release ios|android [options]
       flyck release --eas

Options:
  --bump patch|minor|major   Raise "version" in app.json before building.
  --build-number <n>         Use this build number instead of the stored one plus 1.
  --unsigned                 iOS: stop at an unsigned .xcarchive. Android: strip the signature.
  --apk                      Android: build an .apk instead of an .aab.
  --abis <list>              Android: ABIs to build, comma separated (default arm64-v8a).
  --no-slim-native           Keep native symbols: Android skips the runtime's export and dead-code trimming,
                             iOS skips stripping local symbols from embedded frameworks.
  --team-id <id>             iOS: Apple team id (or FLYCK_IOS_TEAM_ID).
  --export-method <method>   iOS: app-store, ad-hoc, development or enterprise (or FLYCK_IOS_EXPORT_METHOD).
  --report-size              Print what makes up the artifact, as flyck size does.
  --dry-run                  Print the commands and versions without building or writing.
  --eas                      Write eas.json, app.config.cjs and .eas/build/*.yml for EAS Build.`;

const exportMethods: Record<string, ExportMethod> = {
  "app-store": "app-store-connect",
  "app-store-connect": "app-store-connect",
  "ad-hoc": "release-testing",
  "release-testing": "release-testing",
  development: "debugging",
  debugging: "debugging",
  enterprise: "enterprise",
};

export function parseExportMethod(value: string): ExportMethod {
  const method = exportMethods[value];
  if (method === undefined)
    throw new Error(
      `flyck release: unknown export method "${value}". Use app-store, ad-hoc, development or enterprise.`,
    );
  return method;
}

export function parseReleaseArgs(argv: readonly string[]): ReleaseArgs {
  const args: ReleaseArgs = {
    platform: undefined,
    bump: undefined,
    buildNumber: undefined,
    unsigned: false,
    apk: false,
    dryRun: false,
    eas: false,
    teamId: undefined,
    exportMethod: undefined,
    abis: defaultReleaseAbis,
    slimNative: true,
    reportSize: false,
  };
  const value = (index: number, flag: string) => {
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("-")) throw new Error(`flyck release: ${flag} needs a value.`);
    return next;
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]!;
    if (arg === "ios" || arg === "android") {
      if (args.platform !== undefined) throw new Error("flyck release: name one platform.");
      args.platform = arg;
    } else if (arg === "--bump") {
      const bump = value(index++, arg);
      if (bump !== "patch" && bump !== "minor" && bump !== "major")
        throw new Error(`flyck release: --bump takes patch, minor or major, not "${bump}".`);
      args.bump = bump;
    } else if (arg === "--build-number") {
      const raw = value(index++, arg);
      if (!/^[1-9]\d*$/.test(raw))
        throw new Error(`flyck release: --build-number takes a positive integer, not "${raw}".`);
      args.buildNumber = Number(raw);
    } else if (arg === "--team-id") args.teamId = value(index++, arg);
    else if (arg === "--export-method") args.exportMethod = parseExportMethod(value(index++, arg));
    else if (arg === "--unsigned") args.unsigned = true;
    else if (arg === "--apk") args.apk = true;
    else if (arg === "--abis") {
      const raw = value(index++, arg);
      const known = ["arm64-v8a", "armeabi-v7a", "x86_64", "x86"];
      const list = raw.split(",").map((abi) => abi.trim());
      const unknown = list.filter((abi) => !known.includes(abi));
      if (list.length === 0 || unknown.length > 0)
        throw new Error(`flyck release: --abis takes ${known.join(", ")}, not "${unknown.join(",") || raw}".`);
      args.abis = list.join(",");
    } else if (arg === "--no-slim-native") args.slimNative = false;
    else if (arg === "--report-size") args.reportSize = true;
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--eas") args.eas = true;
    else throw new Error(`flyck release: unknown argument "${arg}".\n${releaseUsage}`);
  }
  if (!args.eas && args.platform === undefined) throw new Error(releaseUsage);
  if (args.apk && args.platform === "ios") throw new Error("flyck release: --apk applies to android only.");
  if (args.platform === "ios" && args.abis !== defaultReleaseAbis)
    throw new Error("flyck release: --abis applies to android only.");
  return args;
}

export function bumpVersion(version: string, bump: Bump): string {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (match === null) throw new Error(`flyck release: app.json "version" must look like 1.2.3, not "${version}".`);
  const [major, minor, patch] = match.slice(1).map(Number) as [number, number, number];
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

type AppJson = Record<string, unknown> & {
  name?: string;
  version?: unknown;
  ios?: Record<string, unknown>;
  android?: Record<string, unknown>;
};

export type ReleaseVersion = { version: string; buildNumber: number };

/** The version and build number a release uses, from app.json and the flags. */
export function releaseVersion(
  app: AppJson,
  platform: Platform,
  args: Partial<Pick<ReleaseArgs, "bump" | "buildNumber">>,
) {
  const stored = app.version ?? "1.0.0";
  if (typeof stored !== "string") throw new Error('flyck release: app.json "version" must be a string.');
  // Bumping by a patch validates the stored version's shape even when it is kept.
  bumpVersion(stored, "patch");
  const version = args.bump === undefined ? stored : bumpVersion(stored, args.bump);
  const key = platform === "ios" ? "buildNumber" : "versionCode";
  const current = app[platform]?.[key] ?? 0;
  if (typeof current !== "number" || !Number.isInteger(current) || current < 0)
    throw new Error(`flyck release: app.json "${platform}.${key}" must be a whole number.`);
  const buildNumber = args.buildNumber ?? current + 1;
  if (platform === "android" && buildNumber > 2_100_000_000)
    throw new Error("flyck release: android.versionCode can't exceed 2100000000.");
  return { version, buildNumber };
}

/** app.json with the release's version and build number written in, keeping every other key. */
export function withReleaseVersion(app: AppJson, platform: Platform, release: ReleaseVersion): AppJson {
  const key = platform === "ios" ? "buildNumber" : "versionCode";
  return { ...app, version: release.version, [platform]: { ...app[platform], [key]: release.buildNumber } };
}

export type AndroidSigning = { storeFile: string; storePassword: string; keyAlias: string; keyPassword: string };

export function androidSigning(env: NodeJS.ProcessEnv): AndroidSigning | undefined {
  const values = {
    storeFile: env.FLYCK_ANDROID_KEYSTORE,
    storePassword: env.FLYCK_ANDROID_KEYSTORE_PASSWORD,
    keyAlias: env.FLYCK_ANDROID_KEY_ALIAS,
    keyPassword: env.FLYCK_ANDROID_KEY_PASSWORD,
  };
  const missing = Object.entries({
    FLYCK_ANDROID_KEYSTORE: values.storeFile,
    FLYCK_ANDROID_KEYSTORE_PASSWORD: values.storePassword,
    FLYCK_ANDROID_KEY_ALIAS: values.keyAlias,
    FLYCK_ANDROID_KEY_PASSWORD: values.keyPassword,
  })
    .filter(([, value]) => value === undefined || value === "")
    .map(([name]) => name);
  if (missing.length === 4) return undefined;
  if (missing.length > 0) throw new Error(`flyck release: set ${missing.join(", ")} too, or none of them.`);
  return values as AndroidSigning;
}

/**
 * A Gradle init script that sets every application variant's version from `flyck.versionCode` and
 * `flyck.versionName`. AGP ignores `android.injected.version.*` on current releases, so the
 * version goes through the variant API instead, and the app's build file stays untouched.
 */
export const versionInitScript = `allprojects {
  plugins.withId("com.android.library") {
    def slim = project.findProperty("flyck.slimCMake")
    if (slim != null && project.path == ":runtime") {
      project.extensions.getByName("android").defaultConfig.externalNativeBuild.cmake.arguments.add("-DCMAKE_PROJECT_INCLUDE=" + slim.toString())
    }
  }
  plugins.withId("com.android.application") {
    def abis = project.findProperty("nitroUIAbis")
    if (abis != null) {
      def filters = project.extensions.getByName("android").defaultConfig.ndk.abiFilters
      filters.clear()
      filters.addAll(abis.toString().split(",").collect { it.trim() })
    }
    def code = project.findProperty("flyck.versionCode")
    def name = project.findProperty("flyck.versionName")
    project.extensions.getByName("androidComponents").onVariants(project.extensions.getByName("androidComponents").selector().all()) { variant ->
      variant.outputs.each { output ->
        if (code != null) output.versionCode.set(Integer.parseInt(code.toString()))
        if (name != null) output.versionName.set(name.toString())
      }
    }
  }
}
`;

/**
 * Included into the Nitro UI runtime's CMake project for release builds. It runs after the runtime's
 * CMakeLists and changes only the NitroUIRuntime target: it exports just `JNI_OnLoad` (every native
 * method is registered from there), so the 30,000-odd C++ symbols leave the dynamic symbol table,
 * and the linker can drop unreferenced code and fold identical functions.
 */
export const slimCMake = `cmake_language(DEFER DIRECTORY "\${CMAKE_SOURCE_DIR}" CALL flyck_slim_runtime)
function(flyck_slim_runtime)
  if(NOT TARGET NitroUIRuntime)
    return()
  endif()
  set(script "\${CMAKE_BINARY_DIR}/flyck-runtime-exports.map")
  file(WRITE "\${script}" "{ global: JNI_OnLoad; local: *; };\\n")
  target_link_options(NitroUIRuntime PRIVATE
    "-Wl,--version-script=\${script}"
    "-Wl,--exclude-libs,ALL"
    "-Wl,--gc-sections"
    "-Wl,--icf=safe")
  set_property(TARGET NitroUIRuntime APPEND PROPERTY LINK_DEPENDS "\${script}")
endfunction()
`;

/**
 * Release builds ship arm64 only. x86_64 serves emulators on Intel hosts and a few Chromebooks;
 * pass `--abis arm64-v8a,x86_64` to keep it. The runtime and the app's prebuilt libraries both follow it.
 */
export const defaultReleaseAbis = "arm64-v8a";

/** Gradle arguments for a release build. AGP's injected signing properties replace the module's signingConfig. */
export function gradleArguments(
  module: string,
  apk: boolean,
  release: ReleaseVersion,
  signing: AndroidSigning | undefined,
  initScript: string,
  native: { abis?: string; slimCMake?: string } = {},
) {
  const args = [
    `:${module}:${apk ? "assembleRelease" : "bundleRelease"}`,
    "--init-script",
    initScript,
    `-Pflyck.versionCode=${release.buildNumber}`,
    `-Pflyck.versionName=${release.version}`,
  ];
  if (native.abis !== undefined) args.push(`-PnitroUIAbis=${native.abis}`);
  if (native.slimCMake !== undefined) args.push(`-Pflyck.slimCMake=${native.slimCMake}`);
  if (signing !== undefined)
    args.push(
      `-Pandroid.injected.signing.store.file=${resolve(signing.storeFile)}`,
      `-Pandroid.injected.signing.store.password=${signing.storePassword}`,
      `-Pandroid.injected.signing.key.alias=${signing.keyAlias}`,
      `-Pandroid.injected.signing.key.password=${signing.keyPassword}`,
    );
  return args;
}

export type IOSSigning = {
  teamId: string;
  exportMethod: ExportMethod;
  apiKey: { path: string; id: string; issuer: string } | undefined;
};

export function iosSigning(
  env: NodeJS.ProcessEnv,
  args: Partial<Pick<ReleaseArgs, "teamId" | "exportMethod">>,
): IOSSigning | undefined {
  const teamId = args.teamId ?? env.FLYCK_IOS_TEAM_ID;
  if (teamId === undefined || teamId === "") return undefined;
  const exportMethod =
    args.exportMethod ??
    (env.FLYCK_IOS_EXPORT_METHOD ? parseExportMethod(env.FLYCK_IOS_EXPORT_METHOD) : "app-store-connect");
  const key = { path: env.FLYCK_ASC_KEY_PATH, id: env.FLYCK_ASC_KEY_ID, issuer: env.FLYCK_ASC_ISSUER_ID };
  const set = Object.values(key).filter((value) => value !== undefined && value !== "").length;
  if (set !== 0 && set !== 3)
    throw new Error("flyck release: set FLYCK_ASC_KEY_PATH, FLYCK_ASC_KEY_ID and FLYCK_ASC_ISSUER_ID together.");
  return {
    teamId,
    exportMethod,
    apiKey: set === 3 ? (key as { path: string; id: string; issuer: string }) : undefined,
  };
}

export function xcodeVersionSettings(release: ReleaseVersion) {
  return [`MARKETING_VERSION=${release.version}`, `CURRENT_PROJECT_VERSION=${release.buildNumber}`];
}

function authentication(signing: IOSSigning) {
  if (signing.apiKey === undefined) return [];
  return [
    "-allowProvisioningUpdates",
    "-authenticationKeyPath",
    resolve(signing.apiKey.path),
    "-authenticationKeyID",
    signing.apiKey.id,
    "-authenticationKeyIssuerID",
    signing.apiKey.issuer,
  ];
}

export function exportOptionsPlist(signing: IOSSigning) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>${signing.exportMethod}</string>
  <key>teamID</key>
  <string>${signing.teamId}</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>destination</key>
  <string>export</string>
</dict>
</plist>
`;
}

type ReleaseContext = { root: string; args: ReleaseArgs; env: NodeJS.ProcessEnv };

function run(command: string, args: readonly string[], cwd: string, dryRun: boolean, secrets: readonly string[] = []) {
  let shown = [command, ...args].map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(" ");
  for (const secret of secrets) if (secret !== "") shown = shown.split(secret).join("****");
  console.log(`$ ${shown}`);
  if (dryRun) return;
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.error !== undefined) throw new Error(`flyck release: could not run ${command}: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`flyck release: ${command} exited with status ${result.status}.`);
}

/** The app's nitro-ui binary, found the way Node resolves packages. */
function nitroUI(root: string) {
  for (let directory = root; ; directory = dirname(directory)) {
    const bin = join(directory, "node_modules", ".bin", "nitro-ui");
    if (existsSync(bin)) return bin;
    if (dirname(directory) === directory)
      throw new Error("flyck release: nitro-ui-cli isn't installed. Run your package manager's install.");
  }
}

function readApp(root: string): AppJson {
  const path = join(root, "app.json");
  if (!existsSync(path)) throw new Error("flyck release: run it from the app root, next to app.json.");
  const app = JSON.parse(readFileSync(path, "utf8")) as AppJson;
  if (app.name !== undefined && (typeof app.name !== "string" || !app.name.trim())) {
    throw new Error('flyck release: app.json "name" must be a non-empty string.');
  }
  return app;
}

function sha256(path: string) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function sizeOf(path: string): number {
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.size;
  const out = spawnSync("du", ["-sk", path], { encoding: "utf8" });
  return Number(out.stdout.split(/\s/)[0]) * 1024;
}

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

function summarize(
  root: string,
  platform: Platform,
  artifact: string,
  release: ReleaseVersion,
  signed: boolean,
  reportSize = false,
) {
  const directory = statSync(artifact).isDirectory();
  const summary = {
    platform,
    path: relative(root, artifact),
    version: release.version,
    buildNumber: release.buildNumber,
    signed,
    bytes: sizeOf(artifact),
    // An .xcarchive is a folder, so it has no single digest.
    sha256: directory ? undefined : sha256(artifact),
  };
  writeFileSync(join(dirname(artifact), "release.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(
    [
      `flyck release ${platform}:`,
      `  path         ${summary.path}`,
      `  version      ${summary.version}`,
      `  build number ${summary.buildNumber}`,
      `  signed       ${signed ? "yes" : "no"}`,
      `  size         ${formatSize(summary.bytes)}`,
      ...(summary.sha256 === undefined ? [] : [`  sha256       ${summary.sha256}`]),
    ].join("\n"),
  );
  if (reportSize) console.log(formatReport(measure(artifact), root));
}

function releaseAndroid({ root, args, env }: ReleaseContext, app: AppJson, release: ReleaseVersion) {
  const signing = args.unsigned ? undefined : androidSigning(env);
  if (!args.unsigned && signing === undefined)
    throw new Error(
      "flyck release android: no upload key. Set FLYCK_ANDROID_KEYSTORE, FLYCK_ANDROID_KEYSTORE_PASSWORD, FLYCK_ANDROID_KEY_ALIAS and FLYCK_ANDROID_KEY_PASSWORD, or pass --unsigned.",
    );
  if (signing !== undefined && !existsSync(signing.storeFile))
    throw new Error(
      `flyck release android: FLYCK_ANDROID_KEYSTORE points at ${signing.storeFile}, which doesn't exist.`,
    );
  const config = (app.android ?? {}) as { project?: string; module?: string };
  const project = resolve(root, config.project ?? "android");
  const module = config.module ?? "app";
  run(nitroUI(root), ["prepare"], root, args.dryRun);
  const secrets = signing === undefined ? [] : [signing.storePassword, signing.keyPassword];
  const initScript = join(root, ".nitro", "flyck-release-version.gradle");
  const slim = join(root, ".nitro", "flyck-release-slim.cmake");
  if (!args.dryRun) {
    mkdirSync(dirname(initScript), { recursive: true });
    writeFileSync(initScript, versionInitScript);
    writeFileSync(slim, slimCMake);
  }
  run(
    join(project, "gradlew"),
    gradleArguments(module, args.apk, release, signing, initScript, {
      abis: args.abis,
      slimCMake: args.slimNative ? slim : undefined,
    }),
    project,
    args.dryRun,
    secrets,
  );
  const extension = args.apk ? "apk" : "aab";
  const built = join(
    project,
    module,
    "build",
    "outputs",
    args.apk ? "apk" : "bundle",
    "release",
    `${module}-release.${extension}`,
  );
  const out = join(root, "dist", "release", "android");
  const artifact = join(
    out,
    `${app.name ?? module}-${release.version}-${release.buildNumber}${args.unsigned ? "-unsigned" : ""}.${extension}`,
  );
  console.log(`$ cp ${relative(root, built)} ${relative(root, artifact)}`);
  if (args.dryRun) return;
  if (!existsSync(built)) throw new Error(`flyck release android: Gradle finished but ${built} is missing.`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(built, artifact);
  // The Nitro UI template signs release with the debug key; an unsigned artifact drops that signature.
  if (args.unsigned) stripSignature(artifact);
  summarize(root, "android", artifact, release, signing !== undefined, args.reportSize);
}

function stripSignature(artifact: string) {
  // `zip -d` rewrites the archive, which drops the APK Signing Block along with the v1 files.
  const result = spawnSync(
    "zip",
    [
      "-q",
      "-d",
      artifact,
      "META-INF/*.SF",
      "META-INF/*.RSA",
      "META-INF/*.EC",
      "META-INF/*.DSA",
      "META-INF/MANIFEST.MF",
    ],
    { stdio: "inherit" },
  );
  // zip exits 12 when nothing matched, which means the artifact was already unsigned.
  if (result.status !== 0 && result.status !== 12)
    throw new Error("flyck release android: could not strip the signature with zip.");
}

function releaseIOS({ root, args, env }: ReleaseContext, app: AppJson, release: ReleaseVersion) {
  const signing = args.unsigned ? undefined : iosSigning(env, args);
  if (!args.unsigned && signing === undefined)
    throw new Error(
      "flyck release ios: no Apple team. Set FLYCK_IOS_TEAM_ID (or --team-id), and FLYCK_ASC_KEY_PATH, FLYCK_ASC_KEY_ID and FLYCK_ASC_ISSUER_ID for automatic signing without a logged-in Xcode, or pass --unsigned for an .xcarchive.",
    );
  if (signing !== undefined && signing.apiKey === undefined && !args.dryRun) {
    const identities = spawnSync("security", ["find-identity", "-v", "-p", "codesigning"], { encoding: "utf8" });
    if (/\b0 valid identities found/.test(identities.stdout ?? ""))
      throw new Error(
        "flyck release ios: this keychain has no code signing identity. Set the App Store Connect API key variables (FLYCK_ASC_KEY_PATH, FLYCK_ASC_KEY_ID, FLYCK_ASC_ISSUER_ID) so Xcode can sign in the cloud, or pass --unsigned.",
      );
  }
  const config = (app.ios ?? {}) as { project?: string; scheme?: string };
  const project = resolve(root, config.project ?? "ios/NitroUI.xcodeproj");
  const scheme = config.scheme ?? "NitroUI";
  const out = join(root, "dist", "release", "ios");
  const name = `${app.name ?? scheme}-${release.version}-${release.buildNumber}`;
  const archive = join(out, `${name}.xcarchive`);
  run(nitroUI(root), ["prepare"], root, args.dryRun);
  if (!args.dryRun) {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
  }
  const base = [
    "-project",
    project,
    "-scheme",
    scheme,
    "-configuration",
    "Release",
    "-destination",
    "generic/platform=iOS",
  ];
  const derived = ["-derivedDataPath", join(root, ".nitro", "release-build")];
  const signingSettings =
    signing === undefined
      ? ["CODE_SIGNING_ALLOWED=NO", "CODE_SIGNING_REQUIRED=NO", "CODE_SIGN_IDENTITY="]
      : [`DEVELOPMENT_TEAM=${signing.teamId}`, "CODE_SIGN_STYLE=Automatic"];
  const auth = signing === undefined ? [] : authentication(signing);
  run(
    "xcodebuild",
    [
      ...base,
      ...derived,
      "-archivePath",
      archive,
      ...auth,
      "archive",
      ...xcodeVersionSettings(release),
      ...signingSettings,
    ],
    root,
    args.dryRun,
  );
  if (args.slimNative && !args.dryRun) stripEmbeddedFrameworks(archive);
  if (signing === undefined) {
    if (!args.dryRun) summarize(root, "ios", archive, release, false, args.reportSize);
    return;
  }
  const options = join(out, "ExportOptions.plist");
  if (!args.dryRun) writeFileSync(options, exportOptionsPlist(signing));
  const exported = join(out, "export");
  run(
    "xcodebuild",
    ["-exportArchive", "-archivePath", archive, "-exportPath", exported, "-exportOptionsPlist", options, ...auth],
    root,
    args.dryRun,
  );
  if (args.dryRun) return;
  const ipa = join(exported, `${scheme}.ipa`);
  if (!existsSync(ipa)) throw new Error(`flyck release ios: the export finished but ${ipa} is missing.`);
  const artifact = join(out, `${name}.ipa`);
  cpSync(ipa, artifact);
  summarize(root, "ios", artifact, release, true, args.reportSize);
}

/**
 * Xcode embeds SwiftPM binary frameworks as shipped, symbol tables included, and `COPY_PHASE_STRIP`
 * doesn't reach them. `strip -x` drops local symbols and keeps the exported ones the app links
 * against. It invalidates the framework's signature, which the export step signs again.
 */
export function stripEmbeddedFrameworks(archive: string) {
  const applications = join(archive, "Products", "Applications");
  if (!existsSync(applications)) return;
  for (const app of readdirSync(applications).filter((name) => name.endsWith(".app"))) {
    const frameworks = join(applications, app, "Frameworks");
    if (!existsSync(frameworks)) continue;
    for (const framework of readdirSync(frameworks).filter((name) => name.endsWith(".framework"))) {
      const binary = join(frameworks, framework, framework.replace(/\.framework$/, ""));
      if (!existsSync(binary)) continue;
      const before = statSync(binary).size;
      const result = spawnSync("xcrun", ["strip", "-x", binary], { encoding: "utf8" });
      if (result.status !== 0) {
        console.log(`flyck release ios: left ${framework} unstripped: ${(result.stderr ?? "").trim()}`);
        continue;
      }
      const saved = before - statSync(binary).size;
      if (saved > 0) console.log(`flyck release ios: stripped ${framework}, ${formatSize(saved)} smaller.`);
    }
  }
}

export type EasProfile = "production" | "preview";

/** Builds each profile runs. `preview` needs no signing: an unsigned APK and an iOS simulator app. */
export function easJson() {
  const profile = (name: EasProfile, platform: Platform) => ({
    config: `flyck-${name}-${platform}.yml`,
    // Flyck signs with its own FLYCK_* variables, so EAS manages no credentials.
    withoutCredentials: true,
    image: "latest",
    ...(name === "preview" && platform === "ios" ? { simulator: true } : {}),
  });
  return {
    cli: { version: ">= 16.0.0", appVersionSource: "local" },
    build: {
      production: { ios: profile("production", "ios"), android: profile("production", "android") },
      preview: {
        distribution: "internal",
        ios: profile("preview", "ios"),
        android: profile("preview", "android"),
      },
    },
    submit: { production: {} },
  };
}

const installSteps = `    - eas/checkout
    - run:
        name: Install Bun
        command: curl -fsSL https://bun.sh/install | bash
    - run:
        name: Install dependencies
        command: |
          export PATH="$HOME/.bun/bin:$PATH"
          cd "$(git rev-parse --show-toplevel)"
          bun install --frozen-lockfile
`;

// EAS's ~/.gradle/init.gradle adds a Maven mirror to every project, which Nitro UI's settings.gradle.kts
// rejects (repositoriesMode FAIL_ON_PROJECT_REPOS), so Gradle fails before it configures the app.
const dropGradleInit = `          rm -f "$HOME/.gradle/init.gradle"
`;

export function easBuildConfig(platform: Platform, profile: EasProfile = "production") {
  const header =
    profile === "production"
      ? `# Runs \`flyck release ${platform}\` on an EAS Build worker and uploads the signed artifact. Signing comes
# from EAS environment variables (the keystore and .p8 as file variables):
${
  platform === "ios"
    ? "# FLYCK_IOS_TEAM_ID, FLYCK_IOS_EXPORT_METHOD, FLYCK_ASC_KEY_PATH, FLYCK_ASC_KEY_ID, FLYCK_ASC_ISSUER_ID."
    : "# FLYCK_ANDROID_KEYSTORE, FLYCK_ANDROID_KEYSTORE_PASSWORD, FLYCK_ANDROID_KEY_ALIAS, FLYCK_ANDROID_KEY_PASSWORD."
}`
      : platform === "ios"
        ? "# Builds an unsigned iOS simulator app on an EAS Build worker and uploads it as a .tar.gz."
        : "# Runs `flyck release android --apk --unsigned` on an EAS Build worker and uploads the APK.";
  let build: string;
  if (platform === "android") {
    const flags = profile === "preview" ? " --apk --unsigned" : "";
    const glob = profile === "preview" ? "*.apk" : "*.aab";
    build = `    - run:
        name: flyck release android
        id: release
        outputs: [artifact]
        command: |
          export PATH="$HOME/.bun/bin:$PATH"
${dropGradleInit}          bunx flyck release android${flags}
          set-output artifact "$(ls "$PWD"/dist/release/android/${glob})"
`;
  } else if (profile === "production") {
    build = `    - run:
        name: flyck release ios
        id: release
        outputs: [artifact]
        command: |
          export PATH="$HOME/.bun/bin:$PATH"
          bunx flyck release ios
          set-output artifact "$(ls "$PWD"/dist/release/ios/*.ipa)"
`;
  } else {
    build = `    - run:
        name: xcodebuild (simulator)
        id: release
        outputs: [artifact]
        command: |
          export PATH="$HOME/.bun/bin:$PATH"
          bunx nitro-ui prepare
          xcodebuild -project ios/NitroUI.xcodeproj -scheme NitroUI -configuration Release \\
            -sdk iphonesimulator -destination "generic/platform=iOS Simulator" \\
            -derivedDataPath .nitro/eas-simulator CODE_SIGNING_ALLOWED=NO build
          app=$(ls -d .nitro/eas-simulator/Build/Products/Release-iphonesimulator/*.app | head -1)
          mkdir -p dist/eas
          tar -czf dist/eas/simulator.tar.gz -C "$(dirname "$app")" "$(basename "$app")"
          set-output artifact "$PWD/dist/eas/simulator.tar.gz"
`;
  }
  return `${header}
build:
  name: Flyck ${profile} (${platform})
  steps:
${installSteps}${build}    - eas/upload_artifact:
        name: Upload the artifact
        inputs:
          # A path relative to the app root isn't found, so the build step passes an absolute one.
          path: \${ steps.release.artifact }
`;
}

/** EAS CLI validates app.json against Expo's schema, which rejects Flyck's numeric ios.buildNumber. */
export function easAppConfig(name: string) {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "app";
  return `// Read by EAS CLI only; Flyck reads app.json. Put the id \`eas project:info\` or expo.dev shows in projectId.
module.exports = () => ({
  name: ${JSON.stringify(name)},
  slug: ${JSON.stringify(slug)},
  extra: { eas: { projectId: process.env.EAS_PROJECT_ID } },
});
`;
}

function scaffoldEas(root: string, dryRun: boolean) {
  const files: [string, string][] = [
    ["eas.json", `${JSON.stringify(easJson(), null, 2)}\n`],
    ["app.config.cjs", easAppConfig(readApp(root).name ?? "app")],
    ...(["production", "preview"] as const).flatMap((profile) =>
      (["ios", "android"] as const).map((platform): [string, string] => [
        `.eas/build/flyck-${profile}-${platform}.yml`,
        easBuildConfig(platform, profile),
      ]),
    ),
  ];
  const written: string[] = [];
  for (const [path, contents] of files) {
    const target = join(root, path);
    if (existsSync(target)) {
      console.log(`flyck release --eas: ${path} exists, left as is.`);
      continue;
    }
    written.push(path);
    if (dryRun) continue;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
  }
  console.log(
    written.length === 0
      ? "flyck release --eas: nothing to write."
      : `flyck release --eas: ${dryRun ? "would write" : "wrote"}\n${written.map((path) => `  ${path}`).join("\n")}\n  Submit a signed build with: eas submit --platform <ios|android> --path <artifact>`,
  );
}

export function release(root: string, argv: readonly string[], env: NodeJS.ProcessEnv = process.env): number {
  const args = parseReleaseArgs(argv);
  if (args.eas) {
    scaffoldEas(root, args.dryRun);
    if (args.platform === undefined) return 0;
  }
  const platform = args.platform!;
  const app = readApp(root);
  const version = releaseVersion(app, platform, args);
  console.log(`flyck release ${platform}: version ${version.version}, build ${version.buildNumber}`);
  const context = { root, args, env };
  if (platform === "android") releaseAndroid(context, app, version);
  else releaseIOS(context, app, version);
  if (!args.dryRun) {
    writeFileSync(join(root, "app.json"), `${JSON.stringify(withReleaseVersion(app, platform, version), null, 2)}\n`);
    console.log(
      `flyck release ${platform}: wrote version ${version.version} and build ${version.buildNumber} to app.json.`,
    );
  }
  return 0;
}
