import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { provideUsageStringTranslations } from "flyck/cli-kit";
import { parseAuth } from "../plugin/auth";
import { parseOptions } from "flyck/cli-kit";
import { readSetupOptions } from "flyck/cli-kit";
import { runSetup as coreSetup } from "flyck/cli-kit";
import { readPluginEntry } from "flyck/cli-kit";

const fixture = join(import.meta.dirname, "../../test/fixtures/template");
const PLIST = "ios/App/Info.plist";
const USAGE = "Unlock your notes with Face ID.";
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
import * as authModule from "./index";
const setup = () =>
  coreSetup(root, readSetupOptions(root, parseOptions(readPluginEntry(root))), [
    { name: "@flyck/auth", module: authModule },
  ]);

// What the i18n package provides: the app's other locales and their finished translations.
let catalogs: Record<string, Record<string, string>> = {};
function configure(options: { i18n?: string[] } = {}) {
  const app = JSON.parse(read("app.json"));
  app.bundler.plugins.push(["@flyck/auth/plugin", { faceIdUsageDescription: USAGE }]);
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

test("uninstall removes Face ID strings while preserving other translated usage strings", () => {
  configure({ i18n: ["en", "es"] });
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { "@flyck/auth": "0.0.0" } }));
  setup();
  const translated = "ios/App/es.lproj/InfoPlist.strings";
  writeFileSync(join(root, translated), read(translated) + '\n"NSCameraUsageDescription" = "Camera";\n');
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: {} }));
  coreSetup(root, parseOptions(readPluginEntry(root)), []);
  expect(read(PLIST)).not.toContain("NSFaceIDUsageDescription");
  expect(read(translated)).not.toContain("NSFaceIDUsageDescription");
  expect(read(translated)).toContain('"NSCameraUsageDescription" = "Camera";');
});
