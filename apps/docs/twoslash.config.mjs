import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Twoslash options for `ts twoslash` / `tsx twoslash` code blocks.
 *
 * Blocks are analyzed as virtual files in `<cwd>/.twoslash`, and their imports resolve from there.
 * The docs app doesn't depend on flyck's runtime (Nitro UI, TanStack), so the blocks are placed in
 * `packages/flyck`, whose `node_modules` has them. Every workspace package then maps to its
 * source, and every third-party dependency of a workspace package maps to its type entry, so
 * hovers show real types without a build.
 */
const packages = fileURLToPath(new URL("../../packages/", import.meta.url));
const cwd = join(packages, "flyck");
const fromFlyck = createRequire(join(cwd, "package.json"));

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** `types` of an `exports` entry, whatever its nesting of conditions. */
function typesOf(entry) {
  if (typeof entry === "string") return entry.endsWith(".d.ts") || entry.endsWith(".ts") ? entry : undefined;
  if (!entry || typeof entry !== "object") return undefined;
  return typesOf(entry.types) ?? typesOf(entry.import) ?? typesOf(entry.default);
}

/** The source file of an export: itself, or the source a `dist` declaration file is built from. */
function sourceOf(dir, types) {
  if (!types.endsWith(".d.ts")) return existsSync(join(dir, types)) ? join(dir, types) : undefined;
  const stem = types.replace(/^\.\/dist\//, "./src/").replace(/\.d\.ts$/, "");
  return [".ts", ".tsx"].map((ext) => join(dir, stem + ext)).find((file) => existsSync(file));
}

function workspacePackages() {
  return readdirSync(packages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(packages, entry.name, "package.json")))
    .map((entry) => ({ dir: join(packages, entry.name), json: readJson(join(packages, entry.name, "package.json")) }))
    .filter((pkg) => pkg.json.name);
}

function resolvable(name) {
  try {
    fromFlyck.resolve(`${name}/package.json`);
    return true;
  } catch {
    return false;
  }
}

function buildPaths() {
  const workspace = workspacePackages();
  const names = new Set(workspace.map((pkg) => pkg.json.name));
  /** @type {Record<string, string[]>} */
  const paths = {};

  // Workspace packages: each export maps to its source.
  for (const { dir, json } of workspace) {
    for (const [subpath, entry] of Object.entries(json.exports ?? {})) {
      const types = typesOf(entry);
      const source = types && sourceOf(dir, types);
      if (source) paths[json.name + subpath.slice(1)] = [source];
    }
  }

  // Third-party dependencies of workspace packages that `packages/flyck` can't resolve.
  for (const { dir, json } of workspace) {
    const require = createRequire(join(dir, "package.json"));
    const deps = { ...json.peerDependencies, ...json.devDependencies, ...json.dependencies };
    for (const name of Object.keys(deps)) {
      if (names.has(name) || paths[name] || resolvable(name)) continue;
      let manifest;
      try {
        manifest = require.resolve(`${name}/package.json`);
      } catch {
        continue;
      }
      const pkg = readJson(manifest);
      const exported = pkg.exports && typeof pkg.exports === "object" && !Array.isArray(pkg.exports);
      const root = exported && "." in pkg.exports ? pkg.exports["."] : exported ? undefined : pkg.exports;
      const types = typesOf(root) ?? pkg.types ?? pkg.typings;
      if (types) paths[name] = [join(dirname(manifest), types)];
    }
  }
  return paths;
}

/**
 * The files where plugins add route options (`notification`, `telemetry`, `flag`) by augmentation,
 * which an app gets by using the plugin. Only these files load, not each plugin's whole source.
 */
function pluginAugmentations() {
  const augmentation = /declare module "(?:@tanstack\/router-core|flyck)"/;
  return workspacePackages()
    .filter(({ json }) => json.name !== "flyck")
    .flatMap(({ dir }) => ["augment.ts", "register.ts"].map((file) => join(dir, "src", file)))
    .filter((file) => existsSync(file) && augmentation.test(readFileSync(file, "utf8")));
}

/** `.mdx` files under `dir`, recursively. */
function mdxFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".mdx"))
    .map((entry) => join(entry.parentPath, entry.name));
}

/**
 * Registers the file routes that snippets create. A snippet has no generated route tree, so
 * `createFileRoute("/_tabs/b/$id")` would reject its path and type the route as `any`. This
 * declares every path a snippet uses under the root route, with its params typed from the path.
 * New paths need a dev server restart.
 */
function routeRegistry() {
  const content = fileURLToPath(new URL("content/docs/", import.meta.url));
  const ids = new Set();
  for (const file of mdxFiles(content)) {
    for (const [, id] of readFileSync(file, "utf8").matchAll(/createFileRoute\("(\/[^"@]*)"\)/g)) ids.add(id);
  }
  const entries = [...ids]
    .sort((a, b) => a.localeCompare(b))
    .map((id) => {
      // Pathless (`_layout`) and group (`(group)`) segments add no URL segment.
      const path = `/${id
        .split("/")
        .filter((segment) => segment && !segment.startsWith("_") && !segment.startsWith("("))
        .join("/")}`;
      const info = `id: ${JSON.stringify(id)}; path: ${JSON.stringify(path)}; fullPath: ${JSON.stringify(path)}`;
      return `    ${JSON.stringify(id)}: { ${info}; preLoaderRoute: unknown; parentRoute: AnyRootRoute };`;
    });
  return [
    'import type { AnyRootRoute } from "@tanstack/router-core";',
    ...pluginAugmentations().map((file) => `import type {} from ${JSON.stringify(file.replace(/\.ts$/, ""))};`),
    'declare module "@tanstack/router-core" {',
    "  interface FileRoutesByPath {",
    ...entries,
    "  }",
    "}",
    "",
  ].join("\n");
}

/** A hover whose whole type is `any`, such as `const id: any`. */
export function isAny(text) {
  return /^(?:\([\w ]+\) )?(?:const |let |var |function |import )?[\w$.]+\??: any$/.test(text.trim());
}

const paths = buildPaths();

/** @type {import("fumadocs-twoslash").TransformerTwoslashOptions["twoslashOptions"]} */
export const twoslashOptions = {
  cwd,
  // Snippets are fragments: a file route's path is only typed once a generated route tree
  // registers it, so compiler errors don't fail the build. Hover types still resolve.
  handbookOptions: { noErrors: true },
  extraFiles: { "flyck-routes.d.ts": routeRegistry() },
  // Without an app's registered router, hooks that read it (`Route.useParams()`,
  // `useLoaderData()`) return `any`. Such hovers say nothing, so they render as plain code.
  filterNode: (node) => !(node.type === "hover" && isAny(node.text)),
  compilerOptions: {
    jsx: "react-jsx",
    moduleResolution: "bundler",
    module: "esnext",
    target: "esnext",
    strict: true,
    skipLibCheck: true,
    paths,
  },
};

/** Changes when the options do, so cached hovers from other options aren't reused. */
export const twoslashCacheKey = createHash("sha256")
  .update(JSON.stringify(twoslashOptions))
  .update(String(twoslashOptions.filterNode))
  .digest("hex")
  .slice(0, 12);
