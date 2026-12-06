import { resolveConventions } from "../plugin/conventions";
import { posixRelative } from "../plugin/paths";
// links — begin
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseAst } from "rolldown/parseAst";
import { linkPolicy, type RouteLinking } from "../linking/routeLinking";
import { parseOptions, type RouterPluginOptions } from "../plugin/options";
import { readPluginEntry } from "./splash";

/** One route of the generated tree: its ids and paths, the file that implements it and its parent. */
export interface TreeRoute {
  id: string;
  /** The route's own path; empty for a pathless layout. */
  path: string;
  fullPath: string;
  /** The module the generated tree imports the route from, relative to the tree. */
  module: string;
  /** The parent route's id, or `__root__`. */
  parent: string;
}

/** The generated tree's route table, and the module its root route is imported from. */
export function parseRouteTree(source: string): { routes: TreeRoute[]; rootModule: string | undefined } {
  const modules = new Map<string, string>();
  for (const match of source.matchAll(/import \{ Route as (\w+) \} from '([^']+)'/g)) {
    modules.set(match[1]!, match[2]!);
  }
  const start = source.indexOf("interface FileRoutesByPath");
  const table = start === -1 ? "" : source.slice(start);
  const entries = [
    ...table.matchAll(
      /'[^']*': \{\s*id: '([^']*)'\s*path: '([^']*)'\s*fullPath: '([^']*)'\s*preLoaderRoute: typeof (\w+)\s*parentRoute: typeof (\w+)\s*\}/g,
    ),
  ];
  const idOf = new Map(entries.map((entry) => [entry[4]!, entry[1]!]));
  const routes = entries.map((entry) => ({
    id: entry[1]!,
    path: entry[2]!,
    fullPath: entry[3]!,
    module: modules.get(entry[4]!) ?? "",
    parent: idOf.get(entry[5]!) ?? "__root__",
  }));
  return { routes, rootModule: modules.get("rootRouteImport") };
}

type Node = { type: string; [key: string]: unknown };

function* properties(node: unknown): Generator<Node> {
  if (Array.isArray(node)) {
    for (const child of node) yield* properties(child);
    return;
  }
  if (typeof node !== "object" || node === null) return;
  const current = node as Node;
  if (current.type === "Property") yield current;
  for (const [key, value] of Object.entries(current)) {
    if (key !== "type" && typeof value === "object") yield* properties(value);
  }
}

const keyName = (property: Node) => {
  const key = property.key as Node & { name?: string; value?: unknown };
  return key.type === "Identifier" ? key.name : key.value;
};

/**
 * Reads a route file's `linking` option. It must be `false` or `{ universal: true }` written as
 * literals, because the hosting files are generated from it without running the app.
 */
export function readLinking(file: string, code = readFileSync(file, "utf8")): RouteLinking | undefined {
  if (!code.includes("linking")) return undefined;
  const program = parseAst(code, { lang: file.endsWith("x") ? "tsx" : "ts" }, file);
  for (const property of properties(program.body)) {
    if (keyName(property) !== "linking") continue;
    const value = property.value as Node & { value?: unknown; properties?: Node[] };
    if (value.type === "Literal" && value.value === false) return false;
    if (value.type === "ObjectExpression") {
      const universal = (value.properties ?? []).find((entry) => keyName(entry) === "universal");
      const flag = universal?.value as (Node & { value?: unknown }) | undefined;
      if (flag?.type === "Literal" && flag.value === true) return { universal: true };
    }
    throw new Error(`${file}: "linking" must be the literal false or { universal: true }.`);
  }
  return undefined;
}

const EXTENSIONS = [".tsx", ".ts", ".jsx", ".js"];

/** The file behind a generated-tree module: the shared file, else the iOS or Android one. */
function routeFile(tree: string, module: string): string | undefined {
  const base = resolve(dirname(tree), module);
  for (const suffix of ["", ".ios", ".android"]) {
    for (const extension of EXTENSIONS) {
      if (existsSync(`${base}${suffix}${extension}`)) return `${base}${suffix}${extension}`;
    }
  }
  return undefined;
}

/** The route paths that accept web links, and those excluded from them, as host patterns (`*` matches any run). */
export interface WebPaths {
  include: string[];
  exclude: string[];
}

/** A route's full path as host patterns: `$id` and splats become `*`; an optional segment gives both forms. */
export function pathPatterns(fullPath: string): string[] {
  let variants = [""];
  for (const segment of fullPath.split("/").filter((part) => part !== "")) {
    const optional = /^\{-\$[^}]*\}$/.test(segment);
    const text = segment.replace(/\{-?\$[^}]*\}/g, "*").replace(/\$[^/]*/g, "*");
    variants = optional
      ? [...variants, ...variants.map((variant) => `${variant}/${text}`)]
      : variants.map((variant) => `${variant}/${text}`);
  }
  return [...new Set(variants.map((variant) => (variant === "" ? "/" : variant)))];
}

/**
 * The web paths of a route tree: every route with a path whose effective `linking` accepts web
 * links is included, and every one `linking: false` excludes is excluded. `linkingOf` reads a
 * route's own option by id (`__root__` for the root route).
 */
export function webPaths(routes: readonly TreeRoute[], linkingOf: (id: string) => RouteLinking | undefined): WebPaths {
  const byId = new Map(routes.map((route) => [route.id, route]));
  const include = new Set<string>();
  const exclude = new Set<string>();
  for (const route of routes) {
    if (route.path === "") continue;
    const chain: { options: { linking?: RouteLinking } }[] = [];
    for (let current: string | undefined = route.id; current !== undefined; current = byId.get(current)?.parent) {
      if (current === "__root__") {
        chain.unshift({ options: { linking: linkingOf("__root__") } });
        break;
      }
      chain.unshift({ options: { linking: linkingOf(current) } });
    }
    const policy = linkPolicy(chain);
    const target = policy.universal ? include : policy.excluded ? exclude : undefined;
    for (const pattern of pathPatterns(route.fullPath))
      target?.add(pattern.length > 1 ? pattern.replace(/\/$/, "") : pattern);
  }
  return { include: [...include].sort(), exclude: [...exclude].sort() };
}

/** The route tree's web paths, read from the generated tree and route files; undefined without a generated tree. */
export function readWebPaths(root: string, options: RouterPluginOptions): WebPaths | undefined {
  const tree = resolveConventions(root, options).generatedRouteTree;
  if (!existsSync(tree)) return undefined;
  const { routes, rootModule } = parseRouteTree(readFileSync(tree, "utf8"));
  const linking = new Map<string, RouteLinking | undefined>();
  const read = (id: string, module: string | undefined) => {
    const file = module === undefined ? undefined : routeFile(tree, module);
    if (file !== undefined) linking.set(id, readLinking(file));
  };
  read("__root__", rootModule);
  for (const route of routes) read(route.id, route.module);
  return webPaths(routes, (id) => linking.get(id));
}

/** The web paths `setup` and `doctor` restrict Android's App Link filter to, read like `links export` does. */
export function webPathsOf(root: string): WebPaths | undefined {
  const entry = readPluginEntry(root);
  return entry === undefined ? undefined : readWebPaths(root, parseOptions(entry));
}

/** `apple-app-site-association`: the app's paths, with the excluded ones first, as `components`. */
export function appSiteAssociation(appIds: readonly string[], paths: WebPaths) {
  return {
    applinks: {
      details: [
        {
          appIDs: [...appIds],
          components: [
            ...paths.exclude.map((path) => ({ "/": path, exclude: true })),
            ...paths.include.map((path) => ({ "/": path })),
          ],
        },
      ],
    },
  };
}

/** `assetlinks.json`: the statement that lets the app handle the domain's links. */
export function assetLinks(packageName: string, fingerprints: readonly string[]) {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: packageName, sha256_cert_fingerprints: [...fingerprints] },
    },
  ];
}

/** Values `links export` takes from flags, over what it finds in the native projects. */
export interface ExportFlags {
  out?: string;
  teamId?: string;
  bundleId?: string;
  packageName?: string;
  sha256: string[];
}

/** The `--flag value` pairs of `args`, with `--sha256` repeatable and comma-separated. */
export function parseFlags(args: readonly string[]): { flags: ExportFlags; rest: string[] } {
  const flags: ExportFlags = { sha256: [] };
  const rest: string[] = [];
  const names: Record<string, (value: string) => void> = {
    "--out": (value) => (flags.out = value),
    "--team-id": (value) => (flags.teamId = value),
    "--bundle-id": (value) => (flags.bundleId = value),
    "--package": (value) => (flags.packageName = value),
    "--sha256": (value) => flags.sha256.push(...value.split(",").filter((part) => part !== "")),
  };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    const set = names[arg];
    if (set === undefined) {
      rest.push(arg);
      continue;
    }
    const value = args[++index];
    if (value === undefined) throw new Error(`${arg} needs a value.`);
    set(value);
  }
  return { flags, rest };
}

const BUNDLE_ID = /^[A-Za-z0-9.-]+$/;
const TEAM_ID = /^[A-Z0-9]{10}$/;
const PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** The app's bundle id and team from the Xcode project: the shortest bundle id is the app's, not an extension's. */
export function iosIdentity(root: string): { bundleId?: string; teamId?: string } {
  const ios = join(root, "ios");
  const project = existsSync(ios) ? readdirSync(ios).find((entry) => entry.endsWith(".xcodeproj")) : undefined;
  const file = project === undefined ? undefined : join(ios, project, "project.pbxproj");
  if (file === undefined || !existsSync(file)) return {};
  const text = readFileSync(file, "utf8");
  const ids = [...text.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = "?([^";\s]+)"?;/g)]
    .map((match) => match[1]!)
    .filter((id) => !id.includes("$("))
    .sort((a, b) => a.length - b.length);
  const team = /DEVELOPMENT_TEAM = "?([A-Z0-9]{10})"?;/.exec(text)?.[1];
  return { bundleId: ids[0], teamId: team };
}

/** The Android application id from the app module's Gradle file. */
export function androidPackage(root: string): string | undefined {
  for (const name of ["build.gradle.kts", "build.gradle"]) {
    const file = join(root, "android/app", name);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    return (
      /applicationId\s*=?\s*["']([^"']+)["']/.exec(text)?.[1] ?? /namespace\s*=?\s*["']([^"']+)["']/.exec(text)?.[1]
    );
  }
  return undefined;
}

function check(label: string, value: string | undefined, pattern: RegExp) {
  if (value !== undefined && !pattern.test(value)) throw new Error(`${label} ${JSON.stringify(value)} is not valid.`);
}

/**
 * `nitro-router links export`: writes `apple-app-site-association` and `assetlinks.json` for the
 * route tree's opted-in routes, ready to host at `/.well-known/` on each linking domain. Returns
 * the files written and what the developer must still fill in.
 */
export function exportLinks(root: string, flags: ExportFlags): { written: string[]; notes: string[] } {
  const options = parseOptions(readPluginEntry(root));
  const domains = options.linking?.domains ?? [];
  if (domains.length === 0) throw new Error(`app.json's nitro-router/plugin "linking" option has no "domains".`);
  const paths = readWebPaths(root, options);
  if (paths === undefined) {
    const tree = posixRelative(root, resolveConventions(root, options).generatedRouteTree);
    throw new Error(`No generated route tree at ${tree}; start the app or build once first.`);
  }
  const ios = iosIdentity(root);
  const bundleId = flags.bundleId ?? ios.bundleId;
  const teamId = flags.teamId ?? ios.teamId;
  const packageName = flags.packageName ?? androidPackage(root);
  check("--bundle-id", bundleId, BUNDLE_ID);
  check("--team-id", teamId, TEAM_ID);
  check("--package", packageName, PACKAGE);
  for (const fingerprint of flags.sha256) check("--sha256", fingerprint, FINGERPRINT);
  const notes: string[] = [];
  if (bundleId === undefined)
    notes.push("ios: pass --bundle-id; the apple-app-site-association appID has a placeholder.");
  if (teamId === undefined) notes.push("ios: pass --team-id; the apple-app-site-association appID has a placeholder.");
  if (packageName === undefined) notes.push("android: pass --package; assetlinks.json has a placeholder.");
  if (flags.sha256.length === 0)
    notes.push("android: pass --sha256 with the signing certificate fingerprint; assetlinks.json has none.");
  if (paths.include.length === 0) {
    notes.push(`no route sets linking: { universal: true }, so the app claims no web path.`);
  }
  if (domains.length > 1) notes.push(`host both files at /.well-known/ on each of: ${domains.join(", ")}.`);
  const out = resolve(root, flags.out ?? ".well-known");
  mkdirSync(out, { recursive: true });
  const aasa = join(out, "apple-app-site-association");
  const links = join(out, "assetlinks.json");
  writeFileSync(
    aasa,
    `${JSON.stringify(appSiteAssociation([`${teamId ?? "TEAMID"}.${bundleId ?? "com.example.app"}`], paths), null, 2)}\n`,
  );
  writeFileSync(links, `${JSON.stringify(assetLinks(packageName ?? "com.example.app", flags.sha256), null, 2)}\n`);
  return { written: [aasa, links], notes };
}

/** The link `links test <path>` opens: `path` as given when it is a URL, else under the scheme or, with `web`, the domain. */
export function testUrl(root: string, path: string, web: boolean): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;
  const linking = parseOptions(readPluginEntry(root)).linking ?? {};
  const rest = path.replace(/^\/+/, "");
  if (web) {
    const domain = linking.domains?.[0];
    if (domain === undefined) throw new Error(`app.json's "linking" option has no "domains" for --web.`);
    return `https://${domain}/${rest}`;
  }
  const scheme = linking.schemes?.[0];
  if (scheme === undefined) throw new Error(`app.json's "linking" option has no "schemes"; pass a full URL or --web.`);
  return `${scheme}://${rest}`;
}

export interface CommandResult {
  status: number | null;
  output: string;
}
export type RunCommand = (command: string, args: readonly string[]) => CommandResult;

const run: RunCommand = (command, args) => {
  const result = spawnSync(command, [...args], { encoding: "utf8" });
  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}${result.error?.message ?? ""}`.trim(),
  };
};

/** The commands that open `url` on the booted simulator and on the running emulator, or on the named `device`. */
export function openCommands(url: string, packageName: string | undefined, device?: string) {
  // `adb shell` joins its arguments and the device's shell reads them, so the URL is quoted.
  const quoted = `'${url.replace(/'/g, `'\\''`)}'`;
  return {
    ios: ["xcrun", ["simctl", "openurl", device ?? "booted", url]] as const,
    android: [
      "adb",
      [
        ...(device === undefined ? ["-e"] : ["-s", device]),
        "shell",
        "am",
        "start",
        "-W",
        "-a",
        "android.intent.action.VIEW",
        "-c",
        "android.intent.category.BROWSABLE",
        "-d",
        quoted,
        ...(packageName === undefined ? [] : [packageName]),
      ],
    ] as const,
  };
}

/** The booted simulators as `udid (name)`, or an empty list when simctl's answer can't be read. */
function bootedSimulators(exec: RunCommand): string[] {
  const result = exec("xcrun", ["simctl", "list", "devices", "booted", "--json"]);
  if (result.status !== 0) return [];
  try {
    const { devices } = JSON.parse(result.output) as {
      devices: Record<string, { udid: string; name: string; state: string }[]>;
    };
    return Object.values(devices)
      .flat()
      .filter((device) => device.state === "Booted")
      .map((device) => `${device.udid} (${device.name})`);
  } catch {
    return [];
  }
}

/**
 * `nitro-router links test <path>`: opens the link on the iOS simulator and the Android
 * emulator, or on the one `platform` names, or on its `device`. Resolves to the lines to print and the exit code.
 */
export function testLink(
  root: string,
  path: string,
  options: { web: boolean; platform?: "ios" | "android" | undefined; device?: string | undefined },
  exec: RunCommand = run,
): { lines: string[]; code: number } {
  const url = testUrl(root, path, options.web);
  const packageName = androidPackage(root);
  check("package", packageName, PACKAGE);
  const commands = openCommands(url, packageName, options.device);
  const platforms = options.platform === undefined ? (["ios", "android"] as const) : ([options.platform] as const);
  const lines: string[] = [];
  let opened = 0;
  for (const platform of platforms) {
    // simctl's "booted" picks one of several booted simulators without saying which, so the link
    // could open on another device while this reports success.
    if (platform === "ios" && options.device === undefined) {
      const booted = bootedSimulators(exec);
      if (booted.length > 1) {
        lines.push(
          `ios: could not open ${url}: ${booted.length} simulators are booted (${booted.join(", ")}); pass --platform ios --device <udid>`,
        );
        continue;
      }
    }
    const [command, args] = commands[platform];
    const result = exec(command, args);
    const failed = result.status !== 0 || (platform === "android" && /Error:|Exception/.test(result.output));
    if (failed) lines.push(`${platform}: could not open ${url}: ${result.output.split("\n")[0] ?? "no output"}`);
    else {
      opened++;
      lines.push(`${platform}: opened ${url}`);
    }
  }
  // Without a named platform, a missing simulator or emulator is not a failure while the other opened.
  const code = options.platform === undefined ? (opened > 0 ? 0 : 1) : opened === platforms.length ? 0 : 1;
  return { lines, code };
}

const linksUsage = `Usage: nitro-router links <command>

Commands:
  export [--out <dir>] [--team-id <id>] [--bundle-id <id>] [--package <name>] [--sha256 <fingerprint>]
         Writes apple-app-site-association and assetlinks.json for the routes that set
         linking: { universal: true }; host them at /.well-known/ on each linking domain.
  test <path> [--web] [--platform ios|android [--device <udid|serial>]]
         Opens a link on the booted iOS simulator and the running Android emulator.`;

/** `nitro-router links ...`: prints its result and returns the exit code. */
/** `links test`'s arguments: one path or URL, `--web`, an optional `--platform ios|android` and its `--device`. */
export function parseTestArgs(args: readonly string[]): {
  target: string;
  web: boolean;
  platform: "ios" | "android" | undefined;
  device?: string;
} {
  const web = args.includes("--web");
  const platformAt = args.indexOf("--platform");
  const platform = platformAt === -1 ? undefined : args[platformAt + 1];
  if (platformAt !== -1 && platform !== "ios" && platform !== "android") {
    throw new Error(`--platform must be ios or android.`);
  }
  const deviceAt = args.indexOf("--device");
  const device = deviceAt === -1 ? undefined : args[deviceAt + 1];
  if (deviceAt !== -1 && (device === undefined || device.startsWith("--"))) throw new Error("--device needs a value.");
  if (device !== undefined && platform === undefined)
    throw new Error("--device needs --platform, since a device belongs to one platform.");
  // The flags' own positions and the values after them.
  const flagged = new Set([platformAt, deviceAt].filter((at) => at !== -1).flatMap((at) => [at, at + 1]));
  const positional = args.filter((arg, index) => arg !== "--web" && !flagged.has(index));
  if (positional.length !== 1) throw new Error("links test takes one path or URL.");
  return {
    target: positional[0]!,
    web,
    platform: platform as "ios" | "android" | undefined,
    ...(device === undefined ? {} : { device }),
  };
}

export function runLinks(root: string, args: readonly string[]): number {
  const [subcommand, ...rest] = args;
  if (subcommand === "export") {
    const { flags, rest: extra } = parseFlags(rest);
    if (extra.length > 0) throw new Error(`links export does not take ${extra.join(" ")}.`);
    const { written, notes } = exportLinks(root, flags);
    console.log(`nitro-router links export: wrote\n${written.map((path) => `  ${relative(root, path)}`).join("\n")}`);
    for (const note of notes) console.log(`  todo: ${note}`);
    return 0;
  }
  if (subcommand === "test") {
    const { target, web, platform, device } = parseTestArgs(rest);
    const { lines, code } = testLink(root, target, { web, platform, device });
    for (const line of lines) console.log(line);
    return code;
  }
  console.log(linksUsage);
  return subcommand === undefined || subcommand === "--help" ? 0 : 1;
}
// links — end
