import { describe, expect, test } from "vite-plus/test";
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

  // The permissions runtime reaches router-core, which reads well-known symbols as it loads, so it
  // must come after the polyfills that define them on Hermes.
  test("the permissions runtime is imported after the entry's polyfills", () => {
    const plugin = permissionsPlugin({}, { camera: "Scan" });
    const transform = (plugin.transform as (code: string, id: string) => { code: string } | null).bind({} as never);
    for (const polyfills of ['import "../polyfills-BsnfYqtm.js";', 'import "../polyfills";']) {
      const entry = [
        'import { a as startupMark } from "../instrumentation-Bw07e-N3.js";',
        polyfills,
        'import { getRouter } from "virtual:nitro-router/router-entry";',
        "",
      ].join("\n");
      const lines = transform(entry, "/app/node_modules/nitro-router/dist/entry/index.js")!.code.split("\n");
      expect(lines.indexOf('import "nitro-router/permissions";')).toBe(lines.indexOf(polyfills) + 1);
    }
  });
});
