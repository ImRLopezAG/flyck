import { join } from "node:path";
import { rolldown, type Plugin } from "rolldown";
import { describe, expect, it } from "vite-plus/test";

const entry = join(import.meta.dirname, "index.tsx");

/** What the plugin's virtual modules give flyck/entry, with the two flags set as a build would. */
function virtualModules(flags: { hasDrawer: boolean; hasQuery: boolean }): Plugin {
  const modules: Record<string, string> = {
    "virtual:flyck/router-entry": "export const getRouter = () => undefined;",
    "virtual:flyck/slots": "export const slots = [];",
    "virtual:flyck/splash": "export const splash = undefined;",
    "virtual:flyck/linking": "export const prefixes = []; export const authCallbacks = [];",
    "virtual:flyck/query": `export const focusManager = undefined; export const onlineManager = undefined; export const hasQuery = ${flags.hasQuery};`,
    "virtual:flyck/theme": "export const theme = undefined; export const platform = undefined;",
    "virtual:flyck/navigators": `export const hasDrawer = ${flags.hasDrawer};`,
  };
  return {
    name: "virtual-modules",
    resolveId: (source) => (source in modules ? `\0${source}` : null),
    load: (id) => (id.startsWith("\0") ? modules[id.slice(1)] : null),
  };
}

/** flyck/entry bundled from source, its packages left external, as an app's release build shakes it. */
async function bundleEntry(flags: { hasDrawer: boolean; hasQuery: boolean }) {
  const build = await rolldown({
    input: entry,
    plugins: [virtualModules(flags)],
    // Every package, including Nitro UI's generated specs, stays out; only flyck's own modules are bundled.
    external: (id) => !id.startsWith(".") && !id.startsWith("/") && !id.startsWith("\0") && !id.startsWith("virtual:"),
    platform: "neutral",
    logLevel: "silent",
  });
  const { output } = await build.generate({ format: "esm" });
  const chunk = output[0];
  return { modules: Object.keys(chunk.modules), code: chunk.code };
}

const drawerModule = (modules: readonly string[]) => modules.some((id) => id.endsWith("native/drawer.tsx"));

describe("flyck/entry tree shaking", () => {
  it("drops the drawer navigator when the route tree has no drawer layout", async () => {
    const { code } = await bundleEntry({ hasDrawer: false, hasQuery: true });
    expect(code).not.toContain('"FlyckDrawer"');
    expect(code).not.toContain("function DrawerNavigator");
  });

  it("keeps the drawer navigator when the route tree has a drawer layout", async () => {
    const { modules, code } = await bundleEntry({ hasDrawer: true, hasQuery: true });
    expect(drawerModule(modules)).toBe(true);
    expect(code).toContain('"FlyckDrawer"');
  });

  it("drops the offline mutation queue without TanStack Query", async () => {
    const without = await bundleEntry({ hasDrawer: false, hasQuery: false });
    const withQuery = await bundleEntry({ hasDrawer: false, hasQuery: true });
    expect(without.code).not.toContain("flyck.offline-mutations");
    expect(withQuery.code).toContain("flyck.offline-mutations");
  });
});
