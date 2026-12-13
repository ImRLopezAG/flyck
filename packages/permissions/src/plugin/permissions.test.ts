import { describe, expect, test } from "vite-plus/test";
import permissionsPlugin, { parsePermissions } from "./permissions";

describe("@flyck/permissions/plugin options", () => {
  test("rejects unknown options, empty usage strings and bad types", () => {
    expect(() => parsePermissions({ wifi: "x" })).toThrow('Unknown @flyck/permissions/plugin option "wifi".');
    expect(() => parsePermissions({ bluetooth: "" })).toThrow("bluetooth must be a non-empty usage string");
    expect(() => parsePermissions({ nfc: true })).toThrow("nfc must be a non-empty usage string");
    expect(() => parsePermissions({ camera: " " })).toThrow("camera must be a non-empty usage string");
    expect(() => parsePermissions({ location: { always: "x" } })).toThrow("location.whenInUse");
    expect(() => parsePermissions({ location: { whenInUse: "x", extra: 1 } })).toThrow('"location.extra"');
    expect(() => parsePermissions({ notifications: "yes" })).toThrow("notifications must be true or false");
  });

  test("Bluetooth and NFC are opt-in: absent options declare neither", () => {
    expect(parsePermissions({ camera: "Scan" })).toEqual({ camera: "Scan" });
    expect(parsePermissions({ bluetooth: "Pair a sensor", nfc: "Read a tag" })).toEqual({
      bluetooth: "Pair a sensor",
      nfc: "Read a tag",
    });
  });

  test("the plugin registers the owning package through the shared registration injector", () => {
    const plugins = permissionsPlugin({ root: import.meta.dirname }, { camera: "Scan" });
    expect(plugins).toHaveLength(1);
    expect(() => permissionsPlugin({ root: import.meta.dirname }, { camera: 3 })).toThrow("camera");
  });
});
