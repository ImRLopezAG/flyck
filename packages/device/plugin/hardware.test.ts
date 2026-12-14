import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  doctor,
  doctorMaps,
  hardwareChecks,
  mapsApiKey,
  moduleEntry,
  parseOptions,
  prepareModules,
  setup,
  setupMaps,
  withMapsKey,
} from "./index";

const packageRoot = new URL("..", import.meta.url).pathname;
const apps: string[] = [];
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const BASE_MANIFEST = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:label="App">
    <activity android:name=".MainActivity" />
  </application>
</manifest>
`;

/** An app that installs this package, with the given plugins, app.json modules and files. */
function app(
  plugins: unknown[],
  {
    modules,
    files = {},
    android = true,
  }: { modules?: string[]; files?: Record<string, string>; android?: boolean } = {},
): string {
  const root = mkdtempSync(join(tmpdir(), "flyck-device-hw-"));
  apps.push(root);
  mkdirSync(join(root, "node_modules/@flyck"), { recursive: true });
  symlinkSync(packageRoot, join(root, "node_modules/@flyck/device"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app" }));
  writeFileSync(
    join(root, "app.json"),
    JSON.stringify({ name: "App", ...(modules ? { modules } : {}), bundler: { plugins } }, null, 2),
  );
  if (android) {
    mkdirSync(join(root, MANIFEST, ".."), { recursive: true });
    writeFileSync(join(root, MANIFEST), BASE_MANIFEST);
  }
  for (const [path, code] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), code);
  }
  return root;
}

afterEach(() => {
  for (const root of apps.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("maps options", () => {
  it("accepts a key or an environment variable, not both, and nothing else", () => {
    expect(parseOptions({ maps: { androidApiKeyEnv: "GOOGLE_MAPS_API_KEY" } }).maps).toEqual({
      androidApiKeyEnv: "GOOGLE_MAPS_API_KEY",
    });
    expect(parseOptions({ modules: ["maps"], maps: { androidApiKey: "abc" } })).toEqual({
      modules: ["maps"],
      strict: false,
      maps: { androidApiKey: "abc" },
    });
    expect(() => parseOptions({ maps: { androidApiKey: "a", androidApiKeyEnv: "B" } })).toThrow("not both");
    expect(() => parseOptions({ maps: { androidApiKey: " " } })).toThrow('"maps.androidApiKey" must be a non-empty');
    expect(() => parseOptions({ maps: { androidApiKeyEnv: "not a name" } })).toThrow("environment variable name");
    expect(() => parseOptions({ maps: { iosKey: "x" } })).toThrow('unknown option "maps.iosKey"');
    expect(() => parseOptions({ maps: "key" })).toThrow('"maps" must be an object');
  });

  it("reads the key from the environment when named", () => {
    expect(mapsApiKey({ androidApiKeyEnv: "KEY" }, { KEY: "secret" })).toEqual({ key: "secret" });
    expect(mapsApiKey({ androidApiKeyEnv: "KEY" }, {})).toEqual({ missingEnv: "KEY" });
    expect(mapsApiKey({ androidApiKeyEnv: "KEY" }, { KEY: "" })).toEqual({ missingEnv: "KEY" });
    expect(mapsApiKey(undefined)).toEqual({});
  });
});

describe("hardware opt-in checks", () => {
  it("fails Bluetooth and NFC without their usage strings in the permissions plugin", () => {
    const root = app(["@flyck/device/plugin"]);
    const { errors } = hardwareChecks(root, undefined, ["bluetooth", "nfc"], {});
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('"bluetooth" is linked, but @flyck/permissions/plugin has no "bluetooth" usage string');
    expect(errors[1]).toContain('no "nfc" usage string');
  });

  it("rejects empty consent text before preparing the native projects", () => {
    const root = app([["@flyck/permissions/plugin", { bluetooth: " ", nfc: "" }]]);
    expect(hardwareChecks(root, undefined, ["bluetooth", "nfc"], {}).errors).toHaveLength(2);
  });

  it("passes once the permissions plugin declares them", () => {
    const root = app([
      "@flyck/device/plugin",
      ["@flyck/permissions/plugin", { bluetooth: "Pair a sensor", nfc: "Read a tag" }],
    ]);
    expect(hardwareChecks(root, undefined, ["bluetooth", "nfc"], {})).toEqual({ errors: [], warnings: [] });
  });

  it("modules the app does not link need nothing", () => {
    const root = app(["@flyck/device/plugin"]);
    expect(hardwareChecks(root, undefined, ["audio", "location"], {})).toEqual({ errors: [], warnings: [] });
  });

  it("fails maps on Android without a provider key, and warns for an unset variable", () => {
    const root = app(["@flyck/device/plugin"]);
    expect(hardwareChecks(root, undefined, ["maps"], {}).errors[0]).toContain("Google Maps SDK needs an API key");
    expect(hardwareChecks(root, { androidApiKeyEnv: "MAPS" }, ["maps"], {})).toEqual({
      errors: [],
      warnings: ['"maps.androidApiKeyEnv" names MAPS, which is not set here; flyck setup needs it.'],
    });
    expect(hardwareChecks(root, { androidApiKeyEnv: "MAPS" }, ["maps"], { MAPS: "k" })).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it("an iOS-only app needs no maps key: MapKit has none", () => {
    const root = app(["@flyck/device/plugin"], { android: false });
    expect(hardwareChecks(root, undefined, ["maps"], {})).toEqual({ errors: [], warnings: [] });
  });

  it("warns when maps options are set but maps is not linked", () => {
    const root = app(["@flyck/device/plugin"]);
    expect(hardwareChecks(root, { androidApiKey: "k" }, [], {}).warnings[0]).toContain("does nothing");
  });

  it("flyck prepare refuses to link Bluetooth an app imports without consent text, and writes nothing", () => {
    const root = app(["@flyck/device/plugin"], {
      files: { "src/index.tsx": 'import { scanForDevices } from "@flyck/device/bluetooth";\n' },
    });
    const before = readFileSync(join(root, "app.json"), "utf8");
    const result = prepareModules(root);
    expect(result.errors.join("\n")).toContain('no "bluetooth" usage string');
    expect(result.written).toEqual([]);
    expect(readFileSync(join(root, "app.json"), "utf8")).toBe(before);
  });

  it("flyck prepare links Bluetooth once the usage string is there", () => {
    const root = app(["@flyck/device/plugin", ["@flyck/permissions/plugin", { bluetooth: "Pair a sensor" }]], {
      files: { "src/index.tsx": 'import { scanForDevices } from "@flyck/device/bluetooth";\n' },
    });
    const result = prepareModules(root);
    expect(result.errors).toEqual([]);
    const modules = (JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { modules: string[] }).modules;
    expect(modules).toContain(moduleEntry("bluetooth"));
  });
});

describe("maps setup", () => {
  it("writes the key as application meta-data between markers, idempotently, and escapes it", () => {
    const next = withMapsKey(BASE_MANIFEST, 'a"b&c');
    expect(next).toContain(
      '<meta-data android:name="com.google.android.geo.API_KEY" android:value="a&quot;b&amp;c" />',
    );
    expect(next.indexOf("flyck device maps: end")).toBeLessThan(next.indexOf("</application>"));
    expect(withMapsKey(next, 'a"b&c')).toBe(next);
    expect(withMapsKey(next, undefined)).toBe(BASE_MANIFEST);
  });

  it("writes the key while maps is linked and removes it once it is not", () => {
    const root = app(["@flyck/device/plugin"]);
    expect(setupMaps(root, { androidApiKeyEnv: "MAPS" }, true, { MAPS: "live-key" }).written).toEqual([
      join(root, MANIFEST),
    ]);
    expect(readFileSync(join(root, MANIFEST), "utf8")).toContain('android:value="live-key"');
    expect(setupMaps(root, { androidApiKeyEnv: "MAPS" }, true, { MAPS: "live-key" }).written).toEqual([]);
    expect(doctorMaps(root, { androidApiKeyEnv: "MAPS" }, true, { MAPS: "live-key" })).toEqual([]);
    expect(doctorMaps(root, { androidApiKeyEnv: "MAPS" }, true, { MAPS: "rotated" })).toEqual([
      "android: the Maps key in the manifest differs from app.json; run flyck setup.",
    ]);
    setupMaps(root, { androidApiKeyEnv: "MAPS" }, false, {});
    expect(readFileSync(join(root, MANIFEST), "utf8")).toBe(BASE_MANIFEST);
  });

  it("fails setup when the named variable is unset, so no build ships without a key", () => {
    const root = app(["@flyck/device/plugin"]);
    expect(() => setupMaps(root, { androidApiKeyEnv: "MAPS" }, true, {})).toThrow(
      "set MAPS to the Google Maps API key",
    );
    expect(readFileSync(join(root, MANIFEST), "utf8")).toBe(BASE_MANIFEST);
    expect(doctorMaps(root, undefined, true, {})).toEqual(["android: maps is linked without a Google Maps API key."]);
  });

  it("the flyck setup and doctor contributions read app.json", () => {
    const root = app([["@flyck/device/plugin", { modules: ["maps"], maps: { androidApiKey: "from-app-json" } }]], {
      modules: [moduleEntry("maps")],
    });
    expect(setup[0]!.run(root).written).toEqual([join(root, MANIFEST)]);
    expect(readFileSync(join(root, MANIFEST), "utf8")).toContain('android:value="from-app-json"');
    expect(doctor[0]!(root)).toEqual([]);
  });

  it("an app without an Android project is left alone", () => {
    const root = app(["@flyck/device/plugin"], { android: false });
    expect(setupMaps(root, { androidApiKey: "k" }, true, {})).toEqual({ written: [], notes: [] });
    expect(existsSync(join(root, MANIFEST))).toBe(false);
  });
});
