import { createRequire } from "node:module";
import { join } from "node:path";
import type { Plugin } from "rolldown";

/** `@flyck/ui`'s List module, from the built package or its sources. */
const LIST_MODULE = /[\\/](?:@flyck[\\/]ui|packages[\\/]ui)[\\/](?:dist|src)[\\/]List\.(?:js|tsx)$/;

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
  return {
    name: "flyck:list-package-guard",
    generateBundle(_options, bundle) {
      if (installed) return;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const [id, module] of Object.entries(chunk.modules)) {
          if (!LIST_MODULE.test(id) || module.renderedLength === 0) continue;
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
