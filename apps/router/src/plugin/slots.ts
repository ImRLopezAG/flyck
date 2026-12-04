import { mkdirSync, writeFileSync } from "node:fs";
import { readFile, rename, stat, writeFile, chmod, chown } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { Generator, getConfig } from "@tanstack/router-generator";
import { importsFromRoutes, syncMirror } from "./generate";
import { rewriteImports } from "./rewriteImports";
import type { ScannedSlot } from "./scan";

/** The folder name of a slot's generated files. */
/** A relative import path from `from`'s folder, without the extension or platform suffix. */
const importFrom = (from: string, file: string) => {
  const path = relative(from, file)
    .split(/[\\/]/)
    .join("/")
    .replace(/\.[cm]?[jt]sx?$/, "")
    .replace(/\.(ios|android)$/, "");
  return path.startsWith(".") ? path : `./${path}`;
};

const slotFolder = (slot: ScannedSlot) =>
  `${slot.layoutId === "__root__" ? "root" : slot.layoutId.slice(1).replace(/[^A-Za-z0-9_$-]+/g, "_")}@${slot.name}`;

/**
 * Fails generation for a slot that can be unmatched and has nothing to show then: every slot
 * needs a `default.tsx` unless a top-level `$` route catches every location.
 */
export function checkSlots(slots: readonly ScannedSlot[], routesDirectory: string) {
  const seen = new Map<string, ScannedSlot>();
  for (const slot of slots) {
    const folder = relative(routesDirectory, slot.directory).split(/[\\/]/).join("/");
    if (slot.defaultFile === undefined && !slot.catchAll) {
      throw new Error(
        `${folder} has no default.tsx. Add ${folder}/default.tsx for locations none of its routes match, ` +
          `or a ${folder}/$.tsx route that matches every location.`,
      );
    }
    const other = seen.get(slot.name);
    if (other !== undefined) {
      throw new Error(`${folder} reuses the slot name "${slot.name}"; slot names must be unique in an app.`);
    }
    seen.set(slot.name, slot);
  }
}

const ROOT_STUB = `import { createRootRoute } from "nitro-router";\n\nexport const Route = createRootRoute();\n`;

/** The fs the generator writes through, rewriting the tree as it lands. */
function generatorFs(tree: string, rewrite: (code: string) => string) {
  return {
    stat: (path: string) => stat(path, { bigint: true }) as never,
    chmod,
    chown,
    writeFile: (path: string, content: string) => writeFile(path, content),
    async readFile(path: string) {
      try {
        const [fileContent, info] = await Promise.all([readFile(path, "utf8"), stat(path, { bigint: true })]);
        return { fileContent, stat: { mtimeMs: info.mtimeMs } };
      } catch {
        return "file-not-existing" as const;
      }
    },
    async rename(from: string, to: string) {
      if (resolve(to) === tree) await writeFile(from, rewrite(await readFile(from, "utf8")));
      await rename(from, to);
    },
  };
}

/** A slot's route paths, as `navigate({ slot })` accepts them. */
export interface SlotPaths {
  layoutId: string;
  name: string;
  paths: string[];
}

/**
 * Generates each slot's route tree as plain JavaScript, so its routes declare no types that
 * would clash with the app's tree, and writes the registry `nitro-router/entry` reads. A slot's
 * routes sit under clones of `__root` and the slot's layouts at runtime.
 */
export async function generateSlots(root: string, slots: readonly ScannedSlot[]): Promise<SlotPaths[]> {
  const cache = resolve(root, "node_modules/.cache/nitro-router/slots");
  mkdirSync(cache, { recursive: true });
  const result: SlotPaths[] = [];
  const lines: string[] = [];
  const entries: string[] = [];
  for (const [index, slot] of slots.entries()) {
    const folder = join(cache, slotFolder(slot));
    const mirror = join(folder, "routes");
    syncMirror(mirror, slot.routes);
    writeFileSync(join(mirror, "__root.tsx"), ROOT_STUB);
    const tree = join(folder, "tree.gen.js");
    const pointAtSlot = importsFromRoutes(folder, mirror, slot.directory);
    // The stub root stays in the mirror; every other route imports the slot's own files.
    const rewrite = (code: string) =>
      pointAtSlot(rewriteImports(code)).replace(
        new RegExp(
          `(["'])\\./${relative(folder, slot.directory)
            .split(/[\\\\/]/)
            .join("/")
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/__root\\1`,
          "g",
        ),
        (_match, quote: string) => `${quote}./routes/__root${quote}`,
      );
    const config = getConfig(
      { routesDirectory: mirror, generatedRouteTree: tree, disableTypes: true, routeFileIgnorePrefix: "-" },
      root,
    );
    const generator = new Generator({ config, root, fs: generatorFs(tree, rewrite), writeRouteFiles: false });
    const logger = (generator as unknown as { logger: { warn(message: string): void } }).logger;
    const warn = logger.warn.bind(logger);
    logger.warn = (message: string) => {
      if (!message.includes("is out of date")) warn(message);
    };
    await generator.run();
    const paths = [...generator.getRoutesByFileMap().values()]
      .map(({ routeId }) => routeId)
      .filter((id) => id !== "/__root")
      .map((id) =>
        id
          .split("/")
          .filter((segment) => segment !== "" && !segment.startsWith("_") && !/^\(.*\)$/.test(segment))
          .join("/"),
      )
      .map((path) => `/${path}`.replace(/\/$/, "") || "/");
    result.push({ layoutId: slot.layoutId, name: slot.name, paths: [...new Set(paths)].sort() });
    lines.push(`import { routeTree as tree${index} } from ${JSON.stringify(`${importFrom(cache, tree)}.js`)};`);
    const fallback =
      slot.defaultFile === undefined
        ? "undefined"
        : (lines.push(`import Default${index} from ${JSON.stringify(importFrom(cache, slot.defaultFile))};`),
          `Default${index}`);
    entries.push(`  [${JSON.stringify(slot.layoutId)}, ${JSON.stringify(slot.name)}, tree${index}, ${fallback}],`);
  }
  const registry = [
    "// Generated by nitro-router/plugin: each slot's layout, name, route tree and default screen.",
    ...lines,
    "export const slots = [",
    ...entries,
    "];",
    "",
  ].join("\n");
  writeFileSync(join(cache, "index.js"), registry);
  return result;
}
