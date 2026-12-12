import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { resolveConventions } from "./conventions";
import { parseOptions } from "./options";
import { APP_ENTRY, appEntryPlugin, isOneLineEntry, routerEntryPlugin, servesAppEntry } from "./virtualEntry";

let cleanup: string[] = [];
afterEach(() => {
  for (const path of cleanup) rmSync(path, { recursive: true, force: true });
  cleanup = [];
});

/** An app whose `flyck/entry` stand-in calls the router flyck resolves, as the real one does. */
function app(files: Record<string, string>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "flyck-app-entry-")));
  cleanup.push(root);
  const all: Record<string, string> = {
    "package.json": '{ "name": "app", "type": "module" }',
    "node_modules/flyck/package.json": JSON.stringify({
      name: "flyck",
      type: "module",
      exports: { "./entry": "./entry.js" },
    }),
    "node_modules/flyck/entry.js":
      'import { getRouter } from "virtual:flyck/router-entry";\nglobalThis.FLYCK_ROUTER = getRouter();\n',
    ...files,
  };
  for (const [path, code] of Object.entries(all)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), code);
  }
  return root;
}

/** Bundles the app from `entry` (relative to the root) the way Nitro UI does, with the absolute path as input. */
async function bundleApp(root: string, entry = "src/index.tsx", input?: unknown) {
  const options = parseOptions(input);
  const build = await rolldown({
    input: join(root, entry),
    cwd: root,
    platform: "neutral",
    plugins: [appEntryPlugin(root, options), routerEntryPlugin(root, options)],
    onLog(level, log, handler) {
      if (log.code === "CIRCULAR_DEPENDENCY") throw new Error(log.message);
      handler(level, log);
    },
  });
  const { output } = await build.generate({ format: "esm" });
  await build.close();
  const chunk = output[0];
  return { code: chunk.code, modules: Object.keys(chunk.modules) };
}

const ROUTER = 'export function getRouter() { return "the router"; }\n';

describe("flyck's app entry", () => {
  it("serves the entry when the app has only src/router.ts", async () => {
    const root = app({ "src/router.ts": ROUTER });
    const { code, modules } = await bundleApp(root);
    expect(modules).toContain(APP_ENTRY);
    expect(modules).toContain(join(root, "src/router.ts"));
    expect(modules).toContain(join(root, "node_modules/flyck/entry.js"));
    expect(code).toContain("the router");
    expect(code).toContain("FLYCK_ROUTER");
  });

  it("still finds a src/router.tsx", async () => {
    const root = app({ "src/router.tsx": ROUTER });
    const { modules } = await bundleApp(root);
    expect(modules).toContain(join(root, "src/router.tsx"));
  });

  it("keeps an index.tsx that only imports flyck/entry", async () => {
    const root = app({ "src/router.ts": ROUTER, "src/index.tsx": 'import "flyck/entry";\n' });
    const { code, modules } = await bundleApp(root);
    expect(modules).not.toContain(APP_ENTRY);
    expect(modules).toContain(join(root, "src/index.tsx"));
    expect(code).toContain("the router");
  });

  it("keeps a custom entry, which runs its own code first", async () => {
    const root = app({
      "src/router.ts": ROUTER,
      "src/main.ts": 'globalThis.CUSTOM = 1;\nimport "flyck/entry";\n',
    });
    const { code, modules } = await bundleApp(root, "src/main.ts");
    expect(modules).not.toContain(APP_ENTRY);
    expect(code).toContain("CUSTOM");
    expect(code).toContain("the router");
  });

  it("serves the entry, with no cycle, when app.json's entry is the router file", async () => {
    const root = app({ "src/router.ts": ROUTER });
    const { code, modules } = await bundleApp(root, "src/router.ts");
    expect(modules).toContain(APP_ENTRY);
    expect(modules.filter((id) => id === join(root, "src/router.ts"))).toHaveLength(1);
    expect(code).toContain("FLYCK_ROUTER");
  });

  it("follows a custom routerEntry and srcDirectory", async () => {
    const root = app({ "app/setup/router.ts": ROUTER });
    const { modules } = await bundleApp(root, "src/index.tsx", {
      srcDirectory: "app",
      routerEntry: "setup/router.ts",
    });
    expect(modules).toContain(APP_ENTRY);
    expect(modules).toContain(join(root, "app/setup/router.ts"));
  });
});

describe("app entry helpers", () => {
  it("prefers router.ts and names it when neither file exists", () => {
    const root = app({});
    expect(resolveConventions(root).routerEntry).toBe(join(root, "src/router.ts"));
    const both = app({ "src/router.ts": ROUTER, "src/router.tsx": ROUTER });
    expect(resolveConventions(both).routerEntry).toBe(join(both, "src/router.ts"));
  });

  it("serves only a missing entry or the router file", () => {
    const root = app({ "src/router.ts": ROUTER, "src/index.tsx": 'import "flyck/entry";\n' });
    const router = join(root, "src/router.ts");
    expect(servesAppEntry(join(root, "src/index.tsx"), router)).toBe(false);
    expect(servesAppEntry(router, router)).toBe(true);
    expect(servesAppEntry(join(root, "src/missing.tsx"), router)).toBe(true);
  });

  it("recognizes a one-line index.tsx", () => {
    const root = app({
      "a.tsx": 'import "flyck/entry";\n',
      "b.tsx": "// The app entry.\nimport 'flyck/entry'\n",
      "c.tsx": 'import "./polyfill";\nimport "flyck/entry";\n',
    });
    expect(isOneLineEntry(join(root, "a.tsx"))).toBe(true);
    expect(isOneLineEntry(join(root, "b.tsx"))).toBe(true);
    expect(isOneLineEntry(join(root, "c.tsx"))).toBe(false);
    expect(isOneLineEntry(join(root, "missing.tsx"))).toBe(false);
  });
});
