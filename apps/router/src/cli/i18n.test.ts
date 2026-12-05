import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { messageId } from "../i18n/core/identity";
import { runI18n } from "./i18n";

let root: string;
const write = (name: string, text: string) => writeFileSync(join(root, name), text);
const read = (name: string) => readFileSync(join(root, name), "utf8");
const HELLO = messageId({ message: "Hello {name}" });

function app(locales: string[]) {
  write("app.json", JSON.stringify({ bundler: { plugins: [["nitro-router/plugin/i18n", { locales }]] } }));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-i18n-cli-"));
  mkdirSync(join(root, "src"), { recursive: true });
  write(
    "src/screen.tsx",
    `import { useT } from "nitro-router/i18n";\nexport function Screen() {\n  const t = useT();\n  return t("Hello {name}", { name: "Ana" });\n}\n`,
  );
  app(["en", "es"]);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe("nitro-router i18n", () => {
  test("extract writes the catalogs, and adds empty entries for a new locale", async () => {
    expect(await runI18n(root, ["extract"])).toBe(0);
    expect(read("src/locales/es.po")).toContain(`msgctxt "${HELLO}"\nmsgid "Hello {name}"\nmsgstr ""`);
    app(["en", "es", "fr"]);
    expect(await runI18n(root, ["extract"])).toBe(0);
    expect(read("src/locales/fr.po")).toContain(`msgctxt "${HELLO}"\nmsgid "Hello {name}"\nmsgstr ""`);
  });

  test("check reports drift without writing", async () => {
    await runI18n(root, ["extract"]);
    write("src/screen.tsx", read("src/screen.tsx").replace("Hello {name}", "Hi {name}"));
    const before = read("src/locales/en.po");
    expect(await runI18n(root, ["check"])).toBe(1);
    expect(read("src/locales/en.po")).toBe(before);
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
