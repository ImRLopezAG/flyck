import { globSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import type { Plugin } from "rolldown";

/** The native modules `@flyck/device` ships, one folder and one subpath each. */
export const DEVICE_MODULES = ["audio", "clipboard", "haptics", "image-picker", "review"] as const;
export type DeviceModuleName = (typeof DEVICE_MODULES)[number];

const NAME = "@flyck/device/plugin";
const IMPORT = /^@flyck\/device\/(audio|clipboard|haptics|image-picker|review)(?:\/.*)?$/;
/** nitro-ui's default for app.json `modules` when the app does not set it. */
const DEFAULT_MODULES = ["Modules/*"];

/** The app.json `modules` entry that links one device module, for an app that installs the package normally. */
export function moduleEntry(name: DeviceModuleName): string {
  return `node_modules/@flyck/device/${name}`;
}

/** The real folder of the `@flyck/device` package the app at `root` resolves. */
function packageFolder(root: string): string | undefined {
  try {
    const require = createRequire(join(root, "package.json"));
    return realpathSync(dirname(require.resolve("@flyck/device/package.json")));
  } catch {
    return undefined;
  }
}

/**
 * The device modules nitro-ui links into the app at `root`: those whose folder matches one of the
 * app.json `modules` patterns. nitro-ui reads that list in `nitro-ui prepare`, before any bundler
 * plugin runs, so it is the one place the choice lives.
 */
export function linkedModules(root: string): Set<DeviceModuleName> {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { modules?: unknown };
  const patterns = Array.isArray(app.modules) ? app.modules.filter((p) => typeof p === "string") : DEFAULT_MODULES;
  const folder = packageFolder(root);
  const linked = new Set<DeviceModuleName>();
  if (folder === undefined) return linked;
  for (const pattern of patterns) {
    // The same scan nitro-ui runs: each match is a folder holding a nitro.json.
    for (const path of globSync(join(pattern, "nitro.json"), { cwd: root })) {
      const directory = realpathSync(join(root, dirname(path)));
      const name = basename(directory) as DeviceModuleName;
      if (dirname(directory) === folder && DEVICE_MODULES.includes(name)) linked.add(name);
    }
  }
  return linked;
}

/** The error for an import of a device module the app does not link. */
export function notLinkedMessage(name: DeviceModuleName): string {
  return (
    `${NAME}: the app imports @flyck/device/${name}, but its native module is not linked. ` +
    `Add "${moduleEntry(name)}" to "modules" in app.json (keep "Modules/*" if the app has local modules), ` +
    `then run nitro-ui prepare.`
  );
}

/**
 * Checks at bundle time that each `@flyck/device/<module>` the app imports is linked through
 * app.json `modules`, so a missing module fails the build instead of throwing on the device.
 */
export default function plugin(context: { root: string }, options?: unknown): Plugin {
  if (options !== undefined && options !== null) throw new Error(`${NAME} takes no options.`);
  let linked: Set<DeviceModuleName> | undefined;
  return {
    name: "flyck:device",
    resolveId(source) {
      const match = IMPORT.exec(source);
      if (match === null) return null;
      linked ??= linkedModules(context.root);
      const name = match[1] as DeviceModuleName;
      if (!linked.has(name)) this.error(notLinkedMessage(name));
      return null;
    },
  };
}
