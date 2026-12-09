import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

const packageRoot = new URL("..", import.meta.url).pathname;
let app: string;

beforeAll(() => {
  // The test reads the built plugin, as an installed app does.
  if (!existsSync(join(packageRoot, "dist/plugin/index.js"))) {
    const build = spawnSync("bun", ["run", "build"], { cwd: packageRoot, encoding: "utf8" });
    if (build.status !== 0) throw new Error(build.stderr);
  }
  app = mkdtempSync(join(tmpdir(), "flyck-device-install-"));
  // A real copy, as npm or pnpm lays it out: Node refuses to strip types from files under node_modules.
  const installed = join(app, "node_modules/@flyck/device");
  mkdirSync(installed, { recursive: true });
  cpSync(join(packageRoot, "package.json"), join(installed, "package.json"));
  cpSync(join(packageRoot, "dist"), join(installed, "dist"), { recursive: true });
  const rolldown = realpathSync(
    dirname(createRequire(join(packageRoot, "package.json")).resolve("rolldown/package.json")),
  );
  symlinkSync(rolldown, join(app, "node_modules/rolldown"));
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "app", type: "module" }));
});

afterAll(() => rmSync(app, { recursive: true, force: true }));

it("loads the flyck CLI module and the bundler plugin from an installed copy under plain Node", () => {
  // What flyck's discover does: resolve package.json `flyck` and import it, then the app.json plugin entry.
  const script = `
    import { createRequire } from "node:module";
    import { pathToFileURL } from "node:url";
    const require = createRequire(process.cwd() + "/package.json");
    const manifest = require("@flyck/device/package.json");
    const own = createRequire(require.resolve("@flyck/device/package.json"));
    const cli = await import(pathToFileURL(own.resolve(manifest.flyck)).href);
    const plugin = await import("@flyck/device/plugin");
    const used = [...cli.scanSource('import { haptics } from "flyck/device"; require("@flyck/device/audio");')].sort();
    console.log(JSON.stringify({ defaultPlugin: cli.defaultPlugin, prepare: cli.prepare.length, plugin: typeof plugin.default, used }));
  `;
  const result = spawnSync("node", ["--input-type=module", "-e", script], { cwd: app, encoding: "utf8" });
  expect(result.stderr).not.toMatch(/ERR_/);
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    defaultPlugin: "@flyck/device/plugin",
    prepare: 1,
    plugin: "function",
    used: ["audio", "haptics"],
  });
});
