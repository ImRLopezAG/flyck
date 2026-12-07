import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applySplash, planUsageStrings } from "flyck/cli-kit";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { messageId } from "../core/identity";
import { encodeCatalog } from "../core/storage";
// Loading the CLI module hands flyck setup this package's catalogs for usage strings.
import "./index";

const fixture = join(import.meta.dirname, "__fixtures__/template");
const USAGE = "Unlock your notes with Face ID.";
const STRINGS = "ios/App/es.lproj/InfoPlist.strings";
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");

function withI18n(locales: string[]) {
  const app = JSON.parse(read("app.json"));
  app.bundler.plugins.push(["@flyck/i18n/plugin", { locales }]);
  writeFileSync(join(root, "app.json"), JSON.stringify(app));
}
function translate(locale: string, pairs: Record<string, string>) {
  mkdirSync(join(root, "src/locales"), { recursive: true });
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
}
function write(strings: Record<string, string>, stale: string[] = []) {
  const plan = planUsageStrings(root, { strings, stale, label: "Usage strings" });
  return { written: applySplash(root, plan.outputs), notes: plan.notes };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-usage-strings-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: usage strings in the app's catalogs", () => {
  test("writes each locale's finished translation, and the source text where none is finished", () => {
    withI18n(["en", "es", "fr"]);
    translate("es", { [USAGE]: "Desbloquea tus notas con Face ID." });
    const { notes } = write({ NSFaceIDUsageDescription: USAGE });
    expect(read(STRINGS)).toContain('"NSFaceIDUsageDescription" = "Desbloquea tus notas con Face ID.";');
    expect(read("ios/App/fr.lproj/InfoPlist.strings")).toContain(`"NSFaceIDUsageDescription" = "${USAGE}";`);
    expect(existsSync(join(root, "ios/App/en.lproj/InfoPlist.strings"))).toBe(false);
    expect(notes.some((note) => note.includes("fr"))).toBe(true);
  });

  test("keeps the app's own keys, removes stale ones, and changes nothing on a rerun", () => {
    withI18n(["en", "es"]);
    translate("es", { "Scan codes": "Escanear códigos" });
    mkdirSync(join(root, "ios/App/es.lproj"), { recursive: true });
    writeFileSync(join(root, STRINGS), '/* App strings */\n"CFBundleDisplayName" = "Notas";\n');
    write({ NSCameraUsageDescription: "Scan codes", NSContactsUsageDescription: "Invite friends" });
    const { notes } = write({ NSCameraUsageDescription: "Scan codes" }, ["NSContactsUsageDescription"]);
    const strings = read(STRINGS);
    expect(strings).toContain("/* App strings */");
    expect(strings).toContain('"CFBundleDisplayName" = "Notas";');
    expect(strings).toContain('"NSCameraUsageDescription" = "Escanear códigos";');
    expect(strings).not.toContain("NSContactsUsageDescription");
    expect(notes).toEqual([]);
    expect(write({ NSCameraUsageDescription: "Scan codes" }).written).toEqual([]);
  });

  test("writes only Info.plist without the i18n plugin", () => {
    write({ NSFaceIDUsageDescription: USAGE });
    expect(existsSync(join(root, STRINGS))).toBe(false);
    expect(read("ios/App/Info.plist")).toContain(USAGE);
  });
});
