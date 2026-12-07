import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { provideUsageStringTranslations } from "../cli-kit/usageStrings";
import { parseAuth } from "../plugin/auth";
import { parseOptions } from "../plugin/options";
import { readSetupOptions } from "./entries";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
const PLIST = "ios/App/Info.plist";
const USAGE = "Unlock your notes with Face ID.";
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, readSetupOptions(root, parseOptions(readPluginEntry(root))));

// What the i18n package provides: the app's other locales and their finished translations.
let catalogs: Record<string, Record<string, string>> = {};
function configure(options: { i18n?: string[] } = {}) {
  const app = JSON.parse(read("app.json"));
  app.bundler.plugins.push(["flyck/plugin/auth", { faceIdUsageDescription: USAGE }]);
  writeFileSync(join(root, "app.json"), JSON.stringify(app));
  const locales = options.i18n?.slice(1);
  if (locales !== undefined) {
    provideUsageStringTranslations(() => ({ locales, translate: (locale, source) => catalogs[locale]?.[source] }));
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-biometrics-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  provideUsageStringTranslations(undefined);
  catalogs = {};
});

describe("flyck setup: Face ID", () => {
  test("auth may carry only the Face ID usage string", () => {
    expect(parseAuth({ faceIdUsageDescription: USAGE })).toEqual({ faceIdUsageDescription: USAGE });
    expect(() => parseAuth({ faceIdUsageDescription: "" })).toThrow(/faceIdUsageDescription/);
  });

  test("writes NSFaceIDUsageDescription, idempotently", () => {
    configure();
    setup();
    const plist = read(PLIST);
    expect(plist).toMatch(/<key>NSFaceIDUsageDescription<\/key>\s*<string>Unlock your notes with Face ID.<\/string>/);
    setup();
    expect(read(PLIST)).toBe(plist);
  });

  test("with i18n, writes each locale's translation, and the source text where none is finished", () => {
    configure({ i18n: ["en", "es", "fr"] });
    catalogs = { es: { [USAGE]: "Desbloquea tus notas con Face ID." } };
    const { notes } = setup();
    expect(read("ios/App/es.lproj/InfoPlist.strings")).toContain(
      '"NSFaceIDUsageDescription" = "Desbloquea tus notas con Face ID.";',
    );
    expect(read("ios/App/fr.lproj/InfoPlist.strings")).toContain(`"NSFaceIDUsageDescription" = "${USAGE}";`);
    expect(existsSync(join(root, "ios/App/en.lproj/InfoPlist.strings"))).toBe(false);
    expect(notes.some((note) => note.includes("fr"))).toBe(true);
  });
});

describe("flyck setup: localized usage strings for Face ID and permissions together", () => {
  const translate = (locale: string, pairs: Record<string, string>) => {
    catalogs[locale] = pairs;
  };
  function withPermissions(options: Record<string, unknown> | undefined) {
    const app = JSON.parse(read("app.json"));
    app.bundler.plugins = app.bundler.plugins.filter(
      (entry: unknown) => !(Array.isArray(entry) && entry[0] === "flyck/plugin/permissions"),
    );
    if (options !== undefined) app.bundler.plugins.push(["flyck/plugin/permissions", options]);
    writeFileSync(join(root, "app.json"), JSON.stringify(app));
  }
  const STRINGS = "ios/App/es.lproj/InfoPlist.strings";

  test("translates both, keeps the app's own keys, and changes nothing on a rerun", () => {
    configure({ i18n: ["en", "es"] });
    withPermissions({ camera: "Scan codes", location: { whenInUse: "Find stores" } });
    translate("es", { [USAGE]: "Desbloquea tus notas con Face ID.", "Scan codes": "Escanear códigos" });
    mkdirSync(join(root, "ios/App/es.lproj"), { recursive: true });
    writeFileSync(join(root, STRINGS), '/* App strings */\n"CFBundleDisplayName" = "Notas";\n');

    const { notes } = setup();
    const strings = read(STRINGS);
    expect(strings).toContain('"CFBundleDisplayName" = "Notas";');
    expect(strings).toContain("/* App strings */");
    expect(strings).toContain('"NSFaceIDUsageDescription" = "Desbloquea tus notas con Face ID.";');
    expect(strings).toContain('"NSCameraUsageDescription" = "Escanear códigos";');
    // No finished translation yet: the source text, and a note.
    expect(strings).toContain('"NSLocationWhenInUseUsageDescription" = "Find stores";');
    expect(notes.some((note) => note.includes("NSLocationWhenInUseUsageDescription"))).toBe(true);
    const plist = read(PLIST);
    expect(plist).toContain("<string>Scan codes</string>");

    expect(setup().written).toEqual([]);
    expect(read(STRINGS)).toBe(strings);
  });

  test("a permission no longer declared leaves the localized files, and the app's keys stay", () => {
    configure({ i18n: ["en", "es"] });
    withPermissions({ camera: "Scan codes", contacts: "Invite friends" });
    mkdirSync(join(root, "ios/App/es.lproj"), { recursive: true });
    writeFileSync(join(root, STRINGS), '"CFBundleDisplayName" = "Notas";\n');
    setup();
    expect(read(STRINGS)).toContain("NSContactsUsageDescription");
    withPermissions({ camera: "Scan codes" });
    setup();
    const strings = read(STRINGS);
    expect(strings).not.toContain("NSContactsUsageDescription");
    expect(strings).toContain('"CFBundleDisplayName" = "Notas";');
    expect(strings).toContain("NSCameraUsageDescription");
    expect(strings).toContain("NSFaceIDUsageDescription");
  });
});
