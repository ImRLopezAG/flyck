import { createRequire } from "node:module";
import { join } from "node:path";
import type { Plugin } from "rolldown";

/** `@flyck/ui`'s List module, from the built package or its sources. */
const LIST_MODULE = /[\\/](?:@flyck[\\/]ui|packages[\\/]ui)[\\/](?:dist|src)[\\/]List\.(?:js|tsx)$/;

/** The List module's exports that render the native list. */
const LIST_EXPORTS = new Set(["List", "SectionList"]);

/** True when the app can resolve `@flyck/list`, the native view behind `List`. */
export function hasListPackage(root: string): boolean {
  try {
    createRequire(join(root, "package.json")).resolve("@flyck/list/package.json");
    return true;
  } catch {
    return false;
  }
}

/**
 * Fails a build whose bundle keeps `List` (or `SectionList`) while the app lacks `@flyck/list`.
 * Without that package, List would render on Nitro UI's own list view and quietly lose exact item
 * sizes, the kept reading position, anchoring and scrollToOffset.
 */
export function listPackageGuard(root: string, installed = hasListPackage(root)): Plugin {
  // Development bundles (rolldown's HMR dev mode, or tree-shaking off) keep every export of a reached
  // module, so they can't tell whether the app renders List. List itself throws there when it renders.
  let treeshaken = true;
  return {
    name: "flyck:list-package-guard",
    options(input) {
      treeshaken = input.treeshake !== false && !input.experimental?.devMode;
    },
    generateBundle(_options, bundle) {
      if (installed || !treeshaken) return;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const [id, module] of Object.entries(chunk.modules)) {
          // The module's top-level code (a context, a proxy) can stay in any bundle that imports
          // `@flyck/ui`, so only a kept `List` or `SectionList` export means the app renders one.
          if (!LIST_MODULE.test(id) || !module.renderedExports.some((name) => LIST_EXPORTS.has(name))) continue;
          this.error(
            "This app renders List from @flyck/ui, but @flyck/list is not installed. " +
              "List needs it for exact item sizes, the kept reading position and anchoring. " +
              "Run `bunx flyck add list`.",
          );
        }
      }
    },
  };
}
