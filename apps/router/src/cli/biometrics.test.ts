import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { messageId } from "../i18n/core/identity";
import { encodeCatalog } from "../i18n/core/storage";
import { parseAuth } from "../plugin/auth";
import { parseOptions } from "../plugin/options";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
const PLIST = "ios/App/Info.plist";
const USAGE = "Unlock your notes with Face ID.";
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root)));

function configure(options: { i18n?: string[] } = {}) {
  const app = JSON.parse(read("app.json"));
  const entry = app.bundler.plugins.find(
    (plugin: unknown) => Array.isArray(plugin) && plugin[0] === "nitro-router/plugin",
  );
  entry[1] = { ...entry[1], auth: { faceIdUsageDescription: USAGE } };
  if (options.i18n !== undefined) app.bundler.plugins.push(["nitro-router/plugin/i18n", { locales: options.i18n }]);
  writeFileSync(join(root, "app.json"), JSON.stringify(app));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-biometrics-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: Face ID", () => {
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
    mkdirSync(join(root, "src/locales"), { recursive: true });
    const id = messageId({ message: USAGE });
    writeFileSync(
      join(root, "src/locales/es.po"),
      encodeCatalog({
        locale: "es",
        messages: {
          [id]: {
            source: USAGE,
            message: "Desbloquea tus notas con Face ID.",
            locations: [],
            obsolete: false,
            fuzzy: false,
          },
        },
      }),
    );
    const { notes } = setup();
    expect(read("ios/App/es.lproj/InfoPlist.strings")).toContain(
      '"NSFaceIDUsageDescription" = "Desbloquea tus notas con Face ID.";',
    );
    expect(read("ios/App/fr.lproj/InfoPlist.strings")).toContain(`"NSFaceIDUsageDescription" = "${USAGE}";`);
    expect(existsSync(join(root, "ios/App/en.lproj/InfoPlist.strings"))).toBe(false);
    expect(notes.some((note) => note.includes("fr"))).toBe(true);
  });
});

describe("nitro-router setup: localized usage strings for Face ID and permissions together", () => {
  const translate = (locale: string, pairs: Record<string, string>) =>
    writeFileSync(
      join(root, `src/locales/${locale}.po`),
      encodeCatalog({
        locale,
        messages: Object.fromEntries(
          Object.entries(pairs).map(([source, message]) => [
            messageId({ message: source }),
            { source, message, locations: [], obsolete: false, fuzzy: false },
          ]),
        ),
      }),
    );
  function withPermissions(options: Record<string, unknown> | undefined) {
    const app = JSON.parse(read("app.json"));
    app.bundler.plugins = app.bundler.plugins.filter(
      (entry: unknown) => !(Array.isArray(entry) && entry[0] === "nitro-router/plugin/permissions"),
    );
    if (options !== undefined) app.bundler.plugins.push(["nitro-router/plugin/permissions", options]);
    writeFileSync(join(root, "app.json"), JSON.stringify(app));
  }
  const STRINGS = "ios/App/es.lproj/InfoPlist.strings";

  test("translates both, keeps the app's own keys, and changes nothing on a rerun", () => {
    configure({ i18n: ["en", "es"] });
    withPermissions({ camera: "Scan codes", location: { whenInUse: "Find stores" } });
    mkdirSync(join(root, "src/locales"), { recursive: true });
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
