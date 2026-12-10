import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "rolldown";
import { readRouterPluginEntry, resolveConventions } from "./conventions";
import type { LinkingPluginOptions } from "./linking";

/**
 * The build registry. Each package's bundler plugin factory tells it what the package adds to the
 * build: lines in the generated route tree's footer, the route options it owns and the URLs it
 * needs linking to know about. Entries are kept per app and platform, so building iOS and then
 * Android in one process keeps two separate sets, and a package that contributes again (a rebuild
 * calls its factory again) replaces what it contributed before.
 */

/** What a bundler plugin factory receives: the fields the registry keys its entries by. */
export interface BuildContext {
  root: string;
  platform?: string | undefined;
}

/** How a footer contribution names a file: its import path from the generated route tree. */
export interface FooterTree {
  importPath(file: string): string;
}

/** Lines a package adds to the generated route tree's footer. */
export interface FooterLines {
  /** Type-only import statements, written above `declare module 'flyck'`. */
  imports?: readonly string[];
  /** `Register` members, key to type, such as `{ flags: "typeof flags" }`. */
  register?: Readonly<Record<string, string>>;
}

/** A package's footer lines, worked out each time the tree is generated; undefined adds nothing. */
export type FooterContribution = (tree: FooterTree) => FooterLines | undefined;

/** A package's footer lines for one generation, as the footer renders them. */
export interface ResolvedFooter {
  packageName: string;
  imports: string[];
  register: Record<string, string>;
}

/** URLs a package needs the app to answer. */
export interface LinkingContribution {
  /** Schemes that open and route the app. */
  schemes?: readonly string[];
  /** Domains whose `https` links open and route the app. */
  domains?: readonly string[];
  /** Full URLs that are registered natively but never route, such as a sign-in redirect. */
  callbacks?: readonly string[];
}

export interface MergedLinkingContribution {
  schemes: string[];
  domains: string[];
  callbacks: string[];
}

/** `Register` keys the core footer writes itself. */
const CORE_REGISTER_KEYS = ["router", "theme"] as const;

interface Entries {
  footer: Map<string, FooterContribution>;
  linking: Map<string, LinkingContribution>;
  optionKeys: Map<string, OptionKeys>;
}

/** The options a package owns: on any route, and on `__root` only. */
export interface OptionKeys {
  routeOptions?: readonly string[];
  rootOptions?: readonly string[];
}

/** One package's option ownership, as the generated prelude declares it to the runtime. */
export interface OptionDeclaration {
  name: string;
  routeOptions: string[];
  rootOptions: string[];
  registerKeys: string[];
}

/**
 * One store per process, shared by every copy of flyck the bundler loads, so a package resolving
 * a different copy still contributes to the same build.
 */
const STORE = Symbol.for("flyck.buildRegistry");
const store = ((globalThis as { [STORE]?: Map<string, Entries> })[STORE] ??= new Map());

/** The root's real path, so a package given a symlinked root shares flyck's entries. */
function realRoot(root: string) {
  try {
    return realpathSync(root);
  } catch {
    return resolve(root);
  }
}

function entries(context: BuildContext): Entries {
  const key = `${realRoot(context.root)}\0${context.platform ?? ""}`;
  let found = store.get(key);
  if (found === undefined) {
    found = { footer: new Map(), linking: new Map(), optionKeys: new Map() };
    store.set(key, found);
  }
  return found;
}

const byName = <T>(map: Map<string, T>) => [...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

/** Adds a package's lines to the generated route tree's footer. */
export function contributeFooter(context: BuildContext, packageName: string, contribution: FooterContribution): void {
  entries(context).footer.set(packageName, contribution);
}

/** Adds URL schemes, domains and never-route callbacks to the app's linking. */
export function contributeLinking(context: BuildContext, packageName: string, contribution: LinkingContribution): void {
  entries(context).linking.set(packageName, contribution);
}

/** Records the route and `__root` options a package owns. */
export function declareOptionKeys(context: BuildContext, packageName: string, keys: OptionKeys): void {
  entries(context).optionKeys.set(packageName, {
    routeOptions: [...(keys.routeOptions ?? [])],
    rootOptions: [...(keys.rootOptions ?? [])],
  });
}

/**
 * Every package's footer lines for this generation, sorted by package name so the output is
 * stable. Two packages contributing the same `Register` key fail the build, naming both.
 */
export function footerContributions(context: BuildContext, tree: FooterTree): ResolvedFooter[] {
  const owners = new Map<string, string>(CORE_REGISTER_KEYS.map((key) => [key, "flyck"]));
  const resolved: ResolvedFooter[] = [];
  for (const [packageName, contribution] of byName(entries(context).footer)) {
    const lines = contribution(tree);
    if (lines === undefined) continue;
    for (const key of Object.keys(lines.register ?? {})) {
      const owner = owners.get(key);
      if (owner !== undefined) {
        throw new Error(`Register key "${key}" is contributed by both ${owner} and ${packageName}.`);
      }
      owners.set(key, packageName);
    }
    resolved.push({ packageName, imports: [...(lines.imports ?? [])], register: { ...lines.register } });
  }
  return resolved;
}

/**
 * Which package owns each route option, or each `__root` option. Two packages owning one option
 * fail the build, naming both.
 */
export function ownedOptionKeys(context: BuildContext, kind: "route" | "root" = "route"): Map<string, string> {
  const owners = new Map<string, string>();
  for (const [packageName, keys] of byName(entries(context).optionKeys)) {
    for (const key of (kind === "route" ? keys.routeOptions : keys.rootOptions) ?? []) {
      const owner = owners.get(key);
      if (owner !== undefined && owner !== packageName) {
        const label = kind === "route" ? "Route option" : "Root option";
        throw new Error(`${label} "${key}" is owned by both ${owner} and ${packageName}.`);
      }
      owners.set(key, packageName);
    }
  }
  return owners;
}

/**
 * Each package's options and `Register` keys for this generation, sorted by package name: what
 * the generated prelude declares before any route module runs, so a route using an option whose
 * package is installed but not registered fails at construction.
 */
export function optionDeclarations(context: BuildContext, tree: FooterTree): OptionDeclaration[] {
  const route = ownedOptionKeys(context, "route");
  const root = ownedOptionKeys(context, "root");
  const declarations = new Map<string, OptionDeclaration>();
  const of = (name: string) => {
    let found = declarations.get(name);
    if (found === undefined) {
      found = { name, routeOptions: [], rootOptions: [], registerKeys: [] };
      declarations.set(name, found);
    }
    return found;
  };
  for (const [key, owner] of route) of(owner).routeOptions.push(key);
  for (const [key, owner] of root) of(owner).rootOptions.push(key);
  for (const footer of footerContributions(context, tree))
    of(footer.packageName).registerKeys.push(...Object.keys(footer.register));
  return byName(declarations).map(([, declaration]) => declaration);
}

/** Every package's linking contribution, merged, without repeats. */
export function linkingContributions(context: BuildContext): MergedLinkingContribution {
  const merged = { schemes: new Set<string>(), domains: new Set<string>(), callbacks: new Set<string>() };
  for (const [, contribution] of byName(entries(context).linking)) {
    for (const key of ["schemes", "domains", "callbacks"] as const) {
      for (const value of contribution[key] ?? []) merged[key].add(value);
    }
  }
  return { schemes: [...merged.schemes], domains: [...merged.domains], callbacks: [...merged.callbacks].sort() };
}

const URL_SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;

/**
 * The app's `linking` option with the contributions added: what `setup` registers natively and
 * `doctor` checks. A callback adds its scheme, or for an `https` callback its domain, so the
 * redirect reaches the app, while never routing.
 */
export function mergeLinking(
  linking: LinkingPluginOptions | undefined,
  contributed: MergedLinkingContribution,
): LinkingPluginOptions {
  const result: LinkingPluginOptions = { ...linking };
  const add = (key: "schemes" | "domains", value: string) => {
    const existing = result[key] ?? [];
    if (!existing.some((entry) => entry.toLowerCase() === value.toLowerCase())) result[key] = [...existing, value];
  };
  for (const scheme of contributed.schemes) add("schemes", scheme);
  for (const domain of contributed.domains) add("domains", domain);
  for (const callback of contributed.callbacks) {
    const scheme = URL_SCHEME.exec(callback)?.[1]?.toLowerCase();
    if (scheme === undefined) continue;
    if (scheme !== "https") add("schemes", scheme);
    else add("domains", new URL(callback).hostname);
  }
  return result;
}

export interface InjectRegistrationOptions {
  /** The module to import; `<packageName>/register` when unset. */
  module?: string;
  /** Must match flyck/plugin's `srcDirectory` when that is not the default. */
  srcDirectory?: string | undefined;
  /** Must match flyck/plugin's `routerEntry`, relative to `srcDirectory`. */
  routerEntry?: string | undefined;
}

/**
 * A bundler plugin that imports a package's registration module at the top of the app's router
 * entry, so the package registers before the router is created. Each injected import is
 * prepended, so packages listed later in app.json register first.
 */
export function injectRegistration(
  context: BuildContext,
  packageName: string,
  options: InjectRegistrationOptions = {},
): Plugin {
  const module = options.module ?? `${packageName}/register`;
  // A package listed in app.json gets no flyck/plugin options; it reads them from app.json.
  const app = readRouterPluginEntry(context.root) ?? {};
  const named = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);
  const routerEntry = resolveConventions(context.root, {
    srcDirectory: options.srcDirectory ?? named(app.srcDirectory),
    routerEntry: options.routerEntry ?? named(app.routerEntry),
  }).routerEntry;
  return {
    name: `flyck:register:${packageName}`,
    transform(source, id) {
      if (id.split("?")[0] !== routerEntry) return null;
      return { code: `import ${JSON.stringify(module)};\n${source}`, map: null };
    },
  };
}
