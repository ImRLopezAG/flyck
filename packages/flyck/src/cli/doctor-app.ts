import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { readRouterPluginEntry, resolveConventions } from "../plugin/conventions";
import { isOneLineEntry, NITRO_DEFAULT_ENTRY } from "../plugin/virtualEntry";
import { iosAppFolder } from "../cli-kit/paths";
import { parsePlist, type PlistValue } from "../cli-kit/plist";
import { check, type Check } from "./doctor-report";
import { expectedNativeModules } from "./doctor-native";
import { packageFolder, readManifest, type DiscoveredModule } from "./discover";
import { findPackageManager, managerCommands } from "./package-manager";

/** Packages whose plugin is opt-in, so `flyck add` doesn't register it and doctor doesn't ask for it. */
export const OPT_IN_PLUGINS: ReadonlySet<string> = new Set(["@flyck/telemetry"]);

type PluginEntry = string | [string, unknown];

function appPlugins(root: string): PluginEntry[] {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { bundler?: { plugins?: unknown[] } };
  return (app.bundler?.plugins ?? []).filter(
    (entry): entry is PluginEntry =>
      typeof entry === "string" || (Array.isArray(entry) && typeof entry[0] === "string"),
  );
}
const pluginName = (entry: PluginEntry) => (typeof entry === "string" ? entry : entry[0]);

/** The package a plugin specifier comes from, or undefined for a relative or absolute path. */
export function pluginPackage(specifier: string): string | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("/")) return undefined;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

const flyckFeature = (name: string) => (name.startsWith("@flyck/") ? name.slice("@flyck/".length) : undefined);

/**
 * app.json plugins come from installed, declared packages, and each installed Flyck package whose
 * plugin `flyck add` registers has its entry.
 */
export function doctorPlugins(root: string, modules: readonly DiscoveredModule[]): Check[] {
  const checks: Check[] = [];
  const { exec, add } = managerCommands(findPackageManager(root).name);
  const manifest = readManifest(root) as ReturnType<typeof readManifest> & {
    devDependencies?: Record<string, string>;
  };
  const declared = { ...manifest.devDependencies, ...manifest.optionalDependencies, ...manifest.dependencies };
  const plugins = appPlugins(root);
  const install = (name: string) => {
    const feature = flyckFeature(name);
    return feature === undefined ? `${add} ${name}` : `${exec} flyck add ${feature}`;
  };
  for (const entry of plugins) {
    const specifier = pluginName(entry);
    const name = pluginPackage(specifier);
    if (name === undefined) continue;
    let folder: string | undefined;
    try {
      folder = packageFolder(root, name);
    } catch {
      folder = undefined;
    }
    if (folder === undefined)
      checks.push(
        check(
          "app.plugin-installed",
          "app config",
          "fail",
          `app.json plugin "${specifier}" comes from ${name}, which isn't installed.`,
          `${install(name)} (or remove the entry from app.json)`,
        ),
      );
    else if (declared[name] === undefined)
      checks.push(
        check(
          "app.plugin-installed",
          "app config",
          "warn",
          `app.json plugin "${specifier}" comes from ${name}, which package.json doesn't list, so it resolves only through another package.`,
          `${add} ${name}@${readManifest(folder).version}`,
        ),
      );
  }
  if (!checks.some((entry) => entry.id === "app.plugin-installed"))
    checks.push(
      check(
        "app.plugin-installed",
        "app config",
        "pass",
        `Every app.json plugin comes from an installed package (${plugins.length}).`,
      ),
    );

  const registered = new Set(plugins.map((entry) => pluginName(entry)));
  const missing = modules.filter(
    ({ name, module }) =>
      module.defaultPlugin !== undefined &&
      !OPT_IN_PLUGINS.has(name) &&
      !registered.has(typeof module.defaultPlugin === "string" ? module.defaultPlugin : module.defaultPlugin[0]),
  );
  for (const { name, module } of missing) {
    const plugin = typeof module.defaultPlugin === "string" ? module.defaultPlugin : module.defaultPlugin![0];
    checks.push(
      check(
        "app.plugin-registered",
        "app config",
        "fail",
        `${name} is installed, but app.json has no "${plugin}" entry in bundler.plugins, so its build step never runs.`,
        `${exec} flyck add ${flyckFeature(name) ?? name}`,
      ),
    );
  }
  if (missing.length === 0)
    checks.push(
      check(
        "app.plugin-registered",
        "app config",
        "pass",
        "Every installed Flyck package that needs a bundler plugin has its app.json entry.",
      ),
    );
  return checks;
}

/**
 * The app's entry: flyck serves it from the router file, so an app needs only `src/router.ts`. A
 * one-line `src/index.tsx` that imports flyck/entry still works, but can go.
 */
export function doctorEntry(root: string): Check[] {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { entry?: unknown };
  const options = readRouterPluginEntry(root) ?? {};
  const named = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);
  const router = resolveConventions(root, {
    srcDirectory: named(options.srcDirectory),
    routerEntry: named(options.routerEntry),
  }).routerEntry;
  const shown = (file: string) => relative(root, file);
  if (!existsSync(router))
    return [
      check(
        "app.entry",
        "app config",
        "fail",
        `The router file ${shown(router)} is missing, so the app has no getRouter() to start from.`,
        `Create ${shown(router)} exporting getRouter(), or point flyck/plugin's "routerEntry" at the file that does`,
      ),
    ];
  const configured = named(app.entry);
  const entry = resolve(root, configured ?? NITRO_DEFAULT_ENTRY);
  if (entry !== router && isOneLineEntry(entry))
    return [
      check(
        "app.entry",
        "app config",
        "warn",
        `${shown(entry)} only imports flyck/entry, which flyck now provides from ${shown(router)}.`,
        `Delete ${shown(entry)}${configured === undefined ? "" : ' and the "entry" field in app.json'}`,
      ),
    ];
  return [
    check(
      "app.entry",
      "app config",
      "pass",
      existsSync(entry) && entry !== router
        ? `The app bundles from its own entry, ${shown(entry)}.`
        : `flyck serves the app's entry from ${shown(router)}.`,
    ),
  ];
}

interface Permission {
  /** The @flyck/permissions/plugin option that writes its usage string. */
  option: string;
  label: string;
  ios: string;
  android: readonly string[];
}

const PERMISSIONS: readonly Permission[] = [
  { option: "camera", label: "the camera", ios: "NSCameraUsageDescription", android: ["android.permission.CAMERA"] },
  {
    option: "microphone",
    label: "the microphone",
    ios: "NSMicrophoneUsageDescription",
    android: ["android.permission.RECORD_AUDIO"],
  },
  {
    option: "contacts",
    label: "contacts",
    ios: "NSContactsUsageDescription",
    android: ["android.permission.READ_CONTACTS", "android.permission.WRITE_CONTACTS"],
  },
  {
    option: "photos",
    label: "the photo library",
    ios: "NSPhotoLibraryUsageDescription",
    android: ["android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VISUAL_USER_SELECTED"],
  },
  {
    option: "location",
    label: "location",
    ios: "NSLocationWhenInUseUsageDescription",
    android: ["android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION"],
  },
  {
    option: "location.always",
    label: "background location",
    ios: "NSLocationAlwaysAndWhenInUseUsageDescription",
    android: ["android.permission.ACCESS_BACKGROUND_LOCATION"],
  },
];

/** Native modules that use a permission whenever they are linked. */
const MODULE_PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  "@flyck/device/audio": ["microphone"],
};

/** The permissions an Android manifest requests, leaving out the ones it removes. */
export function manifestPermissions(manifest: string): Set<string> {
  const names = new Set<string>();
  for (const match of manifest.matchAll(/<uses-permission(?:-sdk-23)?\b([^>]*)>/g)) {
    const attributes = match[1]!;
    if (/tools:node\s*=\s*"remove"/.test(attributes)) continue;
    const name = /android:name\s*=\s*"([^"]+)"/.exec(attributes)?.[1];
    if (name !== undefined) names.add(name);
  }
  return names;
}

/** The @flyck/permissions/plugin options app.json declares, as dotted keys such as `location.always`. */
function declaredPermissionOptions(plugins: readonly PluginEntry[]): Set<string> | undefined {
  const entry = plugins.find((plugin) => pluginName(plugin) === "@flyck/permissions/plugin");
  if (entry === undefined) return undefined;
  const options = (typeof entry === "string" ? {} : (entry[1] ?? {})) as Record<string, unknown>;
  const keys = new Set(Object.keys(options));
  const location = options.location as { always?: unknown } | undefined;
  if (location?.always !== undefined) keys.add("location.always");
  return keys;
}

const optionSnippet = (option: string) =>
  option === "location.always"
    ? `"location": { "whenInUse": "<why>", "always": "<why>" }`
    : option === "location"
      ? `"location": { "whenInUse": "<why>" }`
      : `"${option}": "<why the app needs it>"`;

/**
 * Every permission the app is granted has its iOS usage string: those the Android manifest requests
 * and those a linked native module uses (and, for a module, its Android permission). Options the
 * @flyck/permissions entry declares are left to that package's own doctor check, which compares them
 * with Info.plist and the manifest.
 */
export function doctorUsageStrings(root: string): Check[] {
  const plugins = appPlugins(root);
  const declared = declaredPermissionOptions(plugins);
  const { exec } = managerCommands(findPackageManager(root).name);
  const fix = (option: string) =>
    `${declared === undefined ? `${exec} flyck add permissions, then add` : "Add"} ${optionSnippet(option)} to the "@flyck/permissions/plugin" entry in app.json, then run ${exec} flyck setup`;

  let plist: Record<string, PlistValue> | undefined;
  try {
    const parsed = parsePlist(readFileSync(join(iosAppFolder(root), "Info.plist"), "utf8"));
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed))
      plist = parsed as Record<string, PlistValue>;
  } catch {
    plist = undefined;
  }
  const manifestPath = join(root, "android", "app", "src", "main", "AndroidManifest.xml");
  const manifest = existsSync(manifestPath) ? readFileSync(manifestPath, "utf8") : undefined;
  const requested = manifest === undefined ? new Set<string>() : manifestPermissions(manifest);

  // Why each permission is granted: the manifest entries and linked modules that use it.
  const grants = new Map<Permission, string[]>();
  const grant = (permission: Permission, reason: string) =>
    grants.set(permission, [...(grants.get(permission) ?? []), reason]);
  for (const permission of PERMISSIONS)
    for (const name of permission.android)
      if (requested.has(name))
        grant(permission, `AndroidManifest.xml requests ${name.replace("android.permission.", "")}`);
  const linked = expectedNativeModules(root).map((module) => module.label);
  const moduleNeeds: { module: string; permission: Permission }[] = [];
  for (const label of linked)
    for (const option of MODULE_PERMISSIONS[label] ?? []) {
      const permission = PERMISSIONS.find((entry) => entry.option === option)!;
      grant(permission, `${label} is linked`);
      moduleNeeds.push({ module: label, permission });
    }

  const checks: Check[] = [];
  for (const [permission, reasons] of grants) {
    if (declared?.has(permission.option)) continue;
    const value = plist?.[permission.ios];
    if (plist !== undefined && (typeof value !== "string" || value.trim() === ""))
      checks.push(
        check(
          "app.usage-strings",
          "app config",
          "fail",
          `${reasons.join(" and ")}, but Info.plist has no ${permission.ios}, so iOS ends the app when it asks for ${permission.label}.`,
          fix(permission.option),
        ),
      );
  }
  for (const { module, permission } of moduleNeeds) {
    if (declared?.has(permission.option) || manifest === undefined) continue;
    if (!permission.android.some((name) => requested.has(name)))
      checks.push(
        check(
          "app.usage-strings",
          "app config",
          "fail",
          `${module} is linked, but AndroidManifest.xml doesn't request ${permission.android[0]!.replace("android.permission.", "")}, so Android refuses ${permission.label}.`,
          fix(permission.option),
        ),
      );
  }
  if (checks.length === 0) {
    const options = [...grants.keys()].map((permission) => permission.option);
    const delegated = options.filter((option) => declared?.has(option));
    const own = options.filter((option) => !declared?.has(option));
    checks.push(
      check(
        "app.usage-strings",
        "app config",
        "pass",
        grants.size === 0
          ? "No permission that needs an iOS usage string is requested."
          : [
              own.length === 0 ? undefined : `Every requested permission has its usage string (${own.join(", ")}).`,
              delegated.length === 0
                ? undefined
                : `${delegated.join(", ")} ${delegated.length === 1 ? "is" : "are"} declared in @flyck/permissions, which the native-files check compares.`,
            ]
              .filter((part) => part !== undefined)
              .join(" "),
      ),
    );
  }
  return checks;
}
