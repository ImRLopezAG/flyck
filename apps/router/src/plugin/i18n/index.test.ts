import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown, watch } from "rolldown";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { messageId } from "../../i18n/core/identity";
import { createSourceTranslator } from "../../i18n/runtime/translator";
import i18nPlugin, { readOptions } from "./index";

const OPTIONS = { sourceLocale: "en", locales: ["en", "es"], catalogsDir: "./src/locales", include: ["src/**/*.tsx"] };
const HELLO = "Hello {name}";
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-i18n-"));
  mkdirSync(join(root, "src/locales"), { recursive: true });
  write(
    "src/screen.tsx",
    `import { useT } from "nitro-router/i18n";\nexport function Screen({ name }: { name: string }) {\n  const t = useT();\n  return t(${JSON.stringify(HELLO)}, { name });\n}\n`,
  );
  write("src/catalog.ts", `export { default } from "virtual:nitro-router/i18n/catalog/es";\n`);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(name: string, contents: string): void {
  writeFileSync(join(root, name), contents);
}

function read(name: string): string {
  return readFileSync(join(root, name), "utf8");
}

async function build(mode: "development" | "production", input = "src/screen.tsx"): Promise<string> {
  const bundle = await rolldown({
    input: join(root, input),
    cwd: root,
    plugins: [i18nPlugin({ root, platform: "ios", mode }, OPTIONS)],
    external: [/^nitro-router\//],
    logLevel: "silent",
  });
  try {
    const { output } = await bundle.generate({ format: "esm" });
    return output[0].code;
  } finally {
    await bundle.close();
  }
}

/** Fills the Spanish entry for `id` in the extracted catalog. */
function translate(id: string, message: string): void {
  const catalog = read("src/locales/es.po");
  const entry = new RegExp(`(msgctxt "${id}"\\nmsgid ".*"\\nmsgstr )""`);
  expect(catalog).toMatch(entry);
  write("src/locales/es.po", catalog.replace(entry, `$1${JSON.stringify(message)}`));
}

async function loadSpanish(): Promise<Record<string, string>> {
  const code = await build("production", "src/catalog.ts");
  const file = join(root, "catalog.mjs");
  writeFileSync(file, code);
  return ((await import(/* @vite-ignore */ `${file}?${Date.now()}`)) as { default: Record<string, string> }).default;
}

test("a development build extracts each message under its content digest", async () => {
  await build("development");
  const id = messageId({ message: HELLO });
  expect(id).toMatch(/^[A-Za-z0-9_-]{6}$/);
  expect(read("src/locales/en.po")).toContain(`msgctxt "${id}"\nmsgid "${HELLO}"`);
  expect(read("src/locales/es.po")).toContain(`msgctxt "${id}"`);
});

test("a production bundle calls t.id with the digest and drops the English literal", async () => {
  await build("development");
  const code = await build("production");
  expect(code).toContain(`.id("${messageId({ message: HELLO })}", { name })`);
  expect(code).not.toContain(HELLO);
});

test("a missing Spanish entry renders the formatted English source", async () => {
  await build("development");
  const t = createSourceTranslator("es", { sourceLocale: "en" }, await loadSpanish());
  expect(t.id(messageId({ message: HELLO }), { name: "Ada" })).toBe("Hello Ada");
});

test("a translated Spanish entry renders from the Spanish catalog", async () => {
  await build("development");
  translate(messageId({ message: HELLO }), "Hola {name}");
  const t = createSourceTranslator("es", { sourceLocale: "en" }, await loadSpanish());
  expect(t.id(messageId({ message: HELLO }), { name: "Ada" })).toBe("Hola Ada");
});

test("a catalog whose ICU arguments disagree with the source fails the production build, naming the message", async () => {
  await build("development");
  const id = messageId({ message: HELLO });
  translate(id, "Hola {nombre}");
  await expect(build("production")).rejects.toThrow(id);
});

test("a production build fails when the catalogs have drifted from the source", async () => {
  await build("development");
  write(
    "src/other.tsx",
    `import { useT } from "nitro-router/i18n";\nexport function Other() {\n  const t = useT();\n  return t("Goodbye");\n}\n`,
  );
  await expect(build("production")).rejects.toThrow(/drifted|missing English ids/);
});

test("editing a catalog while watching rebuilds the catalog module with the new text", async () => {
  await build("development");
  const id = messageId({ message: HELLO });
  const outputs: string[] = [];
  const watcher = watch({
    input: join(root, "src/catalog.ts"),
    cwd: root,
    plugins: [i18nPlugin({ root, platform: "ios", mode: "development" }, OPTIONS)],
    output: { dir: join(root, "out"), format: "esm" },
    logLevel: "silent",
    watch: { buildDelay: 10 },
  });
  try {
    await new Promise<void>((done, failed) => {
      watcher.on("event", async (event) => {
        if (event.code === "ERROR") failed(event.error);
        if (event.code !== "BUNDLE_END") return;
        await event.result.close();
        outputs.push(readFileSync(join(root, "out/catalog.js"), "utf8"));
        if (outputs.length === 1) translate(id, "Hola {name}");
        else done();
      });
    });
  } finally {
    await watcher.close();
  }
  expect(outputs[0]).not.toContain("Hola {name}");
  expect(outputs[1]).toContain("Hola {name}");
});

test("options are validated", () => {
  expect(() => readOptions({ locales: ["en"], sourceLocale: "fr" })).toThrow(/sourceLocale/);
  expect(() => readOptions({ locales: ["../en"] })).toThrow(/locale/);
  expect(() => readOptions({ locales: ["en"], extra: true })).toThrow(/extra/);
  expect(readOptions({ locales: ["en", "es"] })).toEqual({
    sourceLocale: "en",
    locales: ["en", "es"],
    catalogsDir: "./src/locales",
    include: ["src/**/*.{ts,tsx}"],
  });
});
