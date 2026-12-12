import { provideDeclaredUsageStrings, readAppEntry } from "flyck/cli-kit";
provideDeclaredUsageStrings((root) => {
  const value = readAppEntry(root, "@flyck/permissions/plugin") as
    | { camera?: string; location?: { whenInUse?: string } }
    | undefined;
  const auth = readAppEntry(root, "@flyck/auth/plugin") as { faceIdUsageDescription?: string } | undefined;
  return [auth?.faceIdUsageDescription, value?.camera, value?.location?.whenInUse].filter(
    (text): text is string => text !== undefined,
  );
});
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { messageId } from "../core/identity";
import { runI18n } from "./i18n";

let root: string;
const write = (name: string, text: string) => writeFileSync(join(root, name), text);
const read = (name: string) => readFileSync(join(root, name), "utf8");
const HELLO = messageId({ message: "Hello {name}" });

function app(locales: string[]) {
  write("app.json", JSON.stringify({ bundler: { plugins: [["@flyck/i18n/plugin", { locales }]] } }));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-i18n-cli-"));
  mkdirSync(join(root, "src"), { recursive: true });
  write(
    "src/screen.tsx",
    `import { useT } from "@flyck/i18n";\nexport function Screen() {\n  const t = useT();\n  return t("Hello {name}", { name: "Ana" });\n}\n`,
  );
  app(["en", "es"]);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe("flyck i18n", () => {
  test("extract adopts a usage string translated in a target catalog before the source catalog had it", async () => {
    write(
      "app.json",
      JSON.stringify({
        bundler: {
          plugins: [
            "flyck/plugin",
            ["@flyck/auth/plugin", { faceIdUsageDescription: "Unlock with Face ID." }],
            ["@flyck/i18n/plugin", { locales: ["en", "es"] }],
          ],
        },
      }),
    );
    expect(await runI18n(root, ["extract"])).toBe(0);
    const id = messageId({ message: "Unlock with Face ID." });
    const entry = (message: string) =>
      `#: app.json\nmsgctxt "${id}"\nmsgid "Unlock with Face ID."\nmsgstr "${message}"\n`;
    write("src/locales/messages.pot", read("src/locales/messages.pot").replace(entry(""), ""));
    write("src/locales/es.po", read("src/locales/es.po").replace(entry(""), entry("Desbloquea con Face ID.")));
    expect(read("src/locales/messages.pot")).not.toContain(id);
    expect(await runI18n(root, ["extract"])).toBe(0);
    expect(read("src/locales/es.po")).toContain(entry("Desbloquea con Face ID."));
    expect(read("src/locales/messages.pot")).toContain(id);
  });

  test("extract keeps the translations of the usage strings app.json declares", async () => {
    const plugins = [
      "flyck/plugin",
      ["@flyck/auth/plugin", { faceIdUsageDescription: "Unlock with Face ID." }],
      ["@flyck/i18n/plugin", { locales: ["en", "es"] }],
      ["@flyck/permissions/plugin", { camera: "Scan codes.", location: { whenInUse: "Find places." } }],
    ];
    write("app.json", JSON.stringify({ bundler: { plugins } }));
    expect(await runI18n(root, ["extract"])).toBe(0);
    const translations = {
      "Unlock with Face ID.": "Desbloquea con Face ID.",
      "Scan codes.": "Escanea códigos.",
      "Find places.": "Busca lugares.",
    };
    let es = read("src/locales/es.po");
    for (const [source, message] of Object.entries(translations)) {
      const entry = `msgctxt "${messageId({ message: source })}"\nmsgid "${source}"\nmsgstr ""`;
      expect(es).toContain(entry);
      es = es.replace(entry, entry.replace('msgstr ""', `msgstr "${message}"`));
    }
    write("src/locales/es.po", es);
    expect(await runI18n(root, ["extract"])).toBe(0);
    const after = read("src/locales/es.po");
    expect(after).not.toContain("#~");
    for (const [source, message] of Object.entries(translations))
      expect(after).toContain(`msgctxt "${messageId({ message: source })}"\nmsgid "${source}"\nmsgstr "${message}"`);
  });

  test("extract writes the catalogs, and adds empty entries for a new locale", async () => {
    expect(await runI18n(root, ["extract"])).toBe(0);
    expect(read("src/locales/es.po")).toContain(`msgctxt "${HELLO}"\nmsgid "Hello {name}"\nmsgstr ""`);
    app(["en", "es", "fr"]);
    expect(await runI18n(root, ["extract"])).toBe(0);
    expect(read("src/locales/fr.po")).toContain(`msgctxt "${HELLO}"\nmsgid "Hello {name}"\nmsgstr ""`);
  });

  test("extract writes the default locale as a template, with the text only in msgid", async () => {
    expect(await runI18n(root, ["extract"])).toBe(0);
    expect(read("src/locales/messages.pot")).toContain(`msgctxt "${HELLO}"\nmsgid "Hello {name}"\nmsgstr ""`);
    expect(existsSync(join(root, "src/locales/en.po"))).toBe(false);
  });

  test("extract replaces an old en.po with the template and keeps the other locales' translations", async () => {
    expect(await runI18n(root, ["extract"])).toBe(0);
    const template = read("src/locales/messages.pot");
    // An app from before the template: the source catalog is en.po, with msgstr repeating msgid.
    write(
      "src/locales/en.po",
      template.replace('msgid "Hello {name}"\nmsgstr ""', 'msgid "Hello {name}"\nmsgstr "Hello {name}"'),
    );
    rmSync(join(root, "src/locales/messages.pot"));
    write(
      "src/locales/es.po",
      read("src/locales/es.po").replace('"Hello {name}"\nmsgstr ""', '"Hello {name}"\nmsgstr "Hola {name}"'),
    );

    expect(await runI18n(root, ["check"])).toBe(1);
    expect(String(vi.mocked(console.error).mock.calls.flat().join("\n"))).toContain("messages.pot is missing");
    expect(await runI18n(root, ["extract"])).toBe(0);
    expect(read("src/locales/messages.pot")).toBe(template);
    expect(existsSync(join(root, "src/locales/en.po"))).toBe(false);
    expect(read("src/locales/es.po")).toContain(`msgstr "Hola {name}"`);
    expect(await runI18n(root, ["check"])).toBe(0);
  });

  test("check reports drift without writing", async () => {
    await runI18n(root, ["extract"]);
    write("src/screen.tsx", read("src/screen.tsx").replace("Hello {name}", "Hi {name}"));
    const before = read("src/locales/messages.pot");
    expect(await runI18n(root, ["check"])).toBe(1);
    expect(read("src/locales/messages.pot")).toBe(before);
    expect(String(vi.mocked(console.error).mock.calls.flat().join("\n"))).toContain("drifted");
  });

  test("check reports a translation whose ICU arguments disagree with the source", async () => {
    await runI18n(root, ["extract"]);
    write(
      "src/locales/es.po",
      read("src/locales/es.po").replace('"Hello {name}"\nmsgstr ""', '"Hello {name}"\nmsgstr "Hola {nombre}"'),
    );
    expect(await runI18n(root, ["check"])).toBe(1);
    expect(String(vi.mocked(console.error).mock.calls.flat().join("\n"))).toContain(HELLO);
  });

  test("check passes empty translations by default, and --strict lists them per locale", async () => {
    app(["en", "es", "fr"]);
    await runI18n(root, ["extract"]);
    write(
      "src/locales/fr.po",
      read("src/locales/fr.po").replace('"Hello {name}"\nmsgstr ""', '"Hello {name}"\nmsgstr "Bonjour {name}"'),
    );
    expect(await runI18n(root, ["check"])).toBe(0);
    expect(await runI18n(root, ["check", "--strict"])).toBe(1);
    const errors = vi.mocked(console.error).mock.calls.flat().join("\n");
    expect(errors).toContain(`src/locales/es.po has 1 untranslated es entries:\n  ${HELLO}: "Hello {name}"`);
    expect(errors).not.toContain("fr.po");
  });

  test("check --strict passes once every entry is translated, and flags fuzzy ones", async () => {
    await runI18n(root, ["extract"]);
    const translated = read("src/locales/es.po").replace(
      '"Hello {name}"\nmsgstr ""',
      '"Hello {name}"\nmsgstr "Hola {name}"',
    );
    write("src/locales/es.po", translated);
    expect(await runI18n(root, ["check", "--strict"])).toBe(0);
    write("src/locales/es.po", translated.replace(`msgctxt "${HELLO}"`, `#, fuzzy\nmsgctxt "${HELLO}"`));
    expect(await runI18n(root, ["check", "--strict"])).toBe(1);
    expect(vi.mocked(console.error).mock.calls.flat().join("\n")).toContain("1 fuzzy es entries to review");
  });

  test("--strict is only for check", async () => {
    await runI18n(root, ["extract"]);
    expect(await runI18n(root, ["extract", "--strict"])).toBe(1);
    expect(await runI18n(root, ["check", "--strict", "--strict"])).toBe(1);
  });

  test("translate fills empty entries through the supplied adapter, keeping ICU arguments", async () => {
    await runI18n(root, ["extract"]);
    write(
      "adapter.mjs",
      `export default { async translate(message, locale) { return message.source.replace("Hello", locale === "es" ? "Hola" : "?"); } };\n`,
    );
    expect(await runI18n(root, ["translate", "--locale", "es", "--provider", "./adapter.mjs"])).toBe(0);
    expect(read("src/locales/es.po")).toContain(`msgstr "Hola {name}"`);
    expect(await runI18n(root, ["check"])).toBe(0);
  });

  test("translate needs an explicit provider and target locale", async () => {
    await runI18n(root, ["extract"]);
    const before = read("src/locales/es.po");
    expect(await runI18n(root, ["translate", "--locale", "es"])).toBe(1);
    expect(read("src/locales/es.po")).toBe(before);
  });
});
