import { describe, expect, test } from "vite-plus/test";
import permissionsPlugin, { parsePermissions } from "./permissions";

describe("@flyck/permissions/plugin options", () => {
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
    expect(() => parsePermissions({ bluetooth: "x" })).toThrow('Unknown @flyck/permissions/plugin option "bluetooth".');
    expect(() => parsePermissions({ camera: " " })).toThrow("camera must be a non-empty usage string");
    expect(() => parsePermissions({ location: { always: "x" } })).toThrow("location.whenInUse");
    expect(() => parsePermissions({ location: { whenInUse: "x", extra: 1 } })).toThrow('"location.extra"');
    expect(() => parsePermissions({ notifications: "yes" })).toThrow("notifications must be true or false");
  });

  test("the plugin registers the owning package through the shared registration injector", () => {
    const plugins = permissionsPlugin({ root: import.meta.dirname }, { camera: "Scan" });
    expect(plugins).toHaveLength(1);
    expect(() => permissionsPlugin({ root: import.meta.dirname }, { camera: 3 })).toThrow("camera");
  });
});
