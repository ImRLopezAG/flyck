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
