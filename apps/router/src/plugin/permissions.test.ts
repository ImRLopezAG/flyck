import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { telemetryPlugin } from "./telemetry";
import permissionsPlugin, { parsePermissions } from "./permissions";

describe("nitro-router/plugin/permissions options", () => {
  test("accepts usage strings, location tiers and notifications", () => {
    expect(
      parsePermissions({
        camera: "Scan codes",
        photos: "Pick a photo",
        location: { whenInUse: "Find stores", always: "Notify when near" },
        notifications: true,
      }),
    ).toEqual({
      camera: "Scan codes",
      photos: "Pick a photo",
      location: { whenInUse: "Find stores", always: "Notify when near" },
      notifications: true,
    });
    expect(parsePermissions(undefined)).toEqual({});
  });

  test("rejects unknown options, empty usage strings and bad types", () => {
    expect(() => parsePermissions({ bluetooth: "x" })).toThrow(
      'Unknown nitro-router/plugin/permissions option "bluetooth".',
    );
    expect(() => parsePermissions({ camera: " " })).toThrow("camera must be a non-empty usage string");
    expect(() => parsePermissions({ location: { always: "x" } })).toThrow("location.whenInUse");
    expect(() => parsePermissions({ location: { whenInUse: "x", extra: 1 } })).toThrow('"location.extra"');
    expect(() => parsePermissions({ notifications: "yes" })).toThrow("notifications must be true or false");
  });

  test("the bundler plugin validates at build time", () => {
    expect(() => permissionsPlugin({}, { camera: 3 })).toThrow("camera");
    expect(permissionsPlugin({}, { camera: "Scan" }).name).toBe("nitro-router:permissions");
  });

  test("the bundler plugin makes the router entry import the permissions runtime", () => {
    const plugin = permissionsPlugin({}, { camera: "Scan" });
    const transform = (plugin.transform as (code: string, id: string) => { code: string } | null).bind({} as never);
    const entry = 'import { getRouter } from "virtual:nitro-router/router-entry";\n';
    const id = "/app/node_modules/nitro-router/dist/entry/index.js";
    expect(transform(entry, id)?.code).toBe(`import "nitro-router/permissions";\n${entry}`);
    expect(transform("export const x = 1;", "/app/src/other.ts")).toBeNull();
    expect(transform("export const x = 1;", id)).toBeNull();
  });

  // The runtime module imports the polyfills first itself, so the plugin only prepends it, however
  // the entry formats or comments its own polyfill import.
  test("the permissions runtime is a plain prepend whatever the entry's polyfill import looks like", () => {
    const plugin = permissionsPlugin({}, { camera: "Scan" });
    const transform = (plugin.transform as (code: string, id: string) => { code: string } | null).bind({} as never);
    const id = "/app/node_modules/nitro-router/dist/entry/index.js";
    for (const polyfills of [
      'import "../polyfills"; // initialization',
      "import   '../polyfills-BsnfYqtm.js'  ;   /* first */",
      '\timport "../polyfills"',
      '/* a */ import "../polyfills";',
    ]) {
      const entry = [polyfills, 'import { getRouter } from "virtual:nitro-router/router-entry";', ""].join("\n");
      expect(transform(entry, id)?.code).toBe(`import "nitro-router/permissions";\n${entry}`);
    }
  });

  test("with the telemetry and permissions transforms combined, the polyfills load first in each runtime and the entry", () => {
    const entry =
      'import "../polyfills"; // initialization\nimport { getRouter } from "virtual:nitro-router/router-entry";\n';
    const id = "/app/node_modules/nitro-router/dist/entry/index.js";
    const telemetry = telemetryPlugin("/nonexistent-app-root");
    (telemetry.buildStart as () => void).call({ addWatchFile() {} } as never);
    const apply = (plugin: { transform?: unknown }, code: string) =>
      (plugin.transform as (code: string, id: string) => { code: string } | null).call({} as never, code, id)!.code;
    const combined = apply(permissionsPlugin({}, { camera: "Scan" }), apply(telemetry, entry));
    expect(combined.split("\n").slice(0, 3)).toEqual([
      'import "nitro-router/permissions";',
      'import "nitro-router/telemetry";',
      'import "../polyfills"; // initialization',
    ]);
    for (const runtime of ["../permissions/index.ts", "../telemetry/index.ts"]) {
      const source = readFileSync(join(import.meta.dirname, runtime), "utf8");
      expect(source.match(/^import\s[^;]*;/m)?.[0]).toBe('import "../polyfills";');
    }
  });

  test("the permissions runtime imports the polyfills before anything that reaches router-core", () => {
    const source = readFileSync(join(import.meta.dirname, "../permissions/index.ts"), "utf8");
    expect(source.match(/^import\s[^;]*;/m)?.[0]).toBe('import "../polyfills";');
  });
});
