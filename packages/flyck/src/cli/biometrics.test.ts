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
