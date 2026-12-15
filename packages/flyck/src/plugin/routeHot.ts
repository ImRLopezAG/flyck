import { isAbsolute, relative } from "node:path";
import type { Plugin } from "rolldown";
import { parseAst } from "rolldown/parseAst";
import { posixRelative } from "./paths";

/** The module route files import the hot update runtime from. */
export const HOT_RUNTIME = "flyck/hot";

type Node = { type: string; [key: string]: unknown };

const nameOf = (node: unknown) => {
  const named = node as { type?: string; name?: string; value?: unknown };
  return named.type === "Identifier" ? named.name : typeof named.value === "string" ? named.value : undefined;
};

/**
 * The names a module exports as values; type-only exports are left out. `*` stands for exports
 * it can't name: `export *`, a destructured declaration or `export =`.
 */
export function valueExports(program: { body: readonly unknown[] }): string[] {
  const names: string[] = [];
  for (const statement of program.body as Node[]) {
    if (statement.exportKind === "type") continue;
    if (statement.type === "ExportDefaultDeclaration") names.push("default");
    else if (statement.type === "ExportAllDeclaration" || statement.type === "TSExportAssignment") names.push("*");
    else if (statement.type === "ExportNamedDeclaration") {
      const declaration = statement.declaration as Node | null;
      if (declaration != null) {
        if (declaration.declare === true) continue;
        if (declaration.type === "VariableDeclaration") {
          for (const declarator of declaration.declarations as Node[]) names.push(nameOf(declarator.id) ?? "*");
        } else if (declaration.type !== "TSTypeAliasDeclaration" && declaration.type !== "TSInterfaceDeclaration") {
          names.push(nameOf(declaration.id) ?? "*");
        }
      }
      for (const specifier of (statement.specifiers as Node[] | undefined) ?? []) {
        if (specifier.exportKind === "type") continue;
        // The footer needs a local Route binding. A re-export or alias may have none.
        const name = nameOf(specifier.exported);
        names.push(statement.source || name !== nameOf(specifier.local) ? "*" : (name ?? "*"));
      }
    }
  }
  return names;
}

/**
 * What a route file runs after its own code in the dev server: it records its route and accepts
 * its own updates, which apply to the route the tree holds instead of reloading the app.
 * `import.meta.hot` is only set in dev server bundles.
 */
export function hotFooter(moduleId: string) {
  const id = JSON.stringify(moduleId);
  return [
    "",
    `import { acceptRouteUpdate as __flyckAcceptRouteUpdate, trackRouteModule as __flyckTrackRouteModule } from "${HOT_RUNTIME}";`,
    "if (import.meta.hot) {",
    `  __flyckTrackRouteModule(${id}, Route);`,
    `  import.meta.hot.accept((next) => { __flyckAcceptRouteUpdate(${id}, next); });`,
    "}",
    "",
  ].join("\n");
}

/**
 * Keeps the app's screens and their state when a route file changes in the dev server.
 *
 * Without it a route file isn't a React Refresh boundary, since it exports a route rather than
 * components, so its update climbs to the app entry and Nitro UI reloads the app at its first
 * screen. This makes each route file that exports only `Route` accept its own updates, and
 * `acceptRouteUpdate` decides at runtime whether the edit applies in place. A file that exports
 * anything else keeps the full reload, since its importers would hold the old values.
 *
 * Only the dev server adds it; release bundles never contain the footer or its runtime.
 */
export function routeHotPlugin(root: string, routesDirectory: string): Plugin {
  return {
    name: "flyck:route-hot",
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (!/\.[cm]?[jt]sx?$/.test(file)) return null;
      const inside = relative(routesDirectory, file);
      if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) return null;
      if (!/\bRoute\b/.test(code)) return null;
      let names: string[];
      try {
        names = valueExports(parseAst(code, { lang: file.endsWith("x") ? "tsx" : "ts" }, file));
      } catch {
        // The bundler reports the syntax error when it parses the file itself.
        return null;
      }
      if (names.length !== 1 || names[0] !== "Route") return null;
      return { code: code + hotFooter(posixRelative(root, file)), map: null };
    },
  };
}
