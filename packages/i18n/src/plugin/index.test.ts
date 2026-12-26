import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown, watch } from "rolldown";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { messageId } from "../core/identity";
import { FALLBACK_PREFIX } from "../core/types";
import { createSourceTranslator } from "../runtime/translator";
import { i18nPlugin, readOptions } from "./index";

const OPTIONS = { sourceLocale: "en", locales: ["en", "es"], catalogsDir: "./locales", include: ["src/**/*.tsx"] };
const HELLO = "Hello {name}";
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-i18n-"));
  mkdirSync(join(root, "src/locales"), { recursive: true });
  write(
    "src/screen.tsx",
    `import { useT } from "@flyck/i18n";\nexport function Screen({ name }: { name: string }) {\n  const t = useT();\n  return t(${JSON.stringify(HELLO)}, { name });\n}\n`,
  );
  write("src/catalog.ts", `export { default } from "virtual:flyck/i18n/catalog/es";\n`);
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
    external: [/^@?flyck(\/|$)/],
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
  expect(read("src/locales/messages.pot")).toContain(`msgctxt "${id}"\nmsgid "${HELLO}"`);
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

test("an untranslated Spanish entry ships its English apart from the translations", async () => {
  await build("development");
  const id = messageId({ message: HELLO });
  const catalog = await loadSpanish();
  expect(Object.hasOwn(catalog, id)).toBe(false);
  expect(catalog[`${FALLBACK_PREFIX}${id}`]).toBe(HELLO);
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

test("a production build fails on an extraction diagnostic, as the check command does", async () => {
  write(
    "src/screen.tsx",
    `import { useT } from "@flyck/i18n";\nexport function Screen() {\n  let t = useT();\n  t = useT();\n  return t("Hi");\n}\n`,
  );
  await build("development");
  await expect(build("production")).rejects.toThrow("src/screen.tsx:3:7");
});

test("a production build fails when the catalogs have drifted from the source", async () => {
  await build("development");
  write(
    "src/other.tsx",
    `import { useT } from "@flyck/i18n";\nexport function Other() {\n  const t = useT();\n  return t("Goodbye");\n}\n`,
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

test("covers AE12: useT() and the { t } argument of tab, screen and screenOptions functions are extracted and rewritten", async () => {
  write(
    "src/route.tsx",
    [
      `import { createFileRoute, createRootRoute } from "flyck";`,
      `import { useT } from "@flyck/i18n";`,
      `export const root = createRootRoute({ screenOptions: ({ t }) => ({ headerBackTitle: t("Back") }) });`,
      `export const Route = createFileRoute("/notes")({`,
      `  tab: ({ t }) => ({ title: t("Notes") }),`,
      `  screen: (args) => ({ title: args.t("Note {id}", { id: args.params.id }) }),`,
      `  component: function Notes() {`,
      `    const t = useT();`,
      `    return t("No notes yet");`,
      `  },`,
      `});`,
      "",
    ].join("\n"),
  );
  await build("development", "src/route.tsx");
  const catalog = read("src/locales/messages.pot");
  const messages = ["Back", "Notes", "Note {id}", "No notes yet"];
  for (const message of messages) expect(catalog).toContain(`msgid ${JSON.stringify(message)}`);
  const code = await build("production", "src/route.tsx");
  for (const message of messages) {
    expect(code).toContain(`.id("${messageId({ message })}"`);
    expect(code).not.toContain(JSON.stringify(message));
  }
  expect(code).toContain(`args.t.id("${messageId({ message: "Note {id}" })}", { id: args.params.id })`);
});

test("the { t } argument of a drawer layout's drawer function is extracted and rewritten", async () => {
  write(
    "src/drawer.tsx",
    [
      `import { createFileRoute } from "flyck";`,
      `export const Route = createFileRoute("/_lists")({`,
      `  navigator: "drawer",`,
      `  drawer: ({ t }) => {`,
      `    const count = 2;`,
      `    return { title: t("Lists"), items: [{ title: t("Unread {count}", { count }), to: "/" }] };`,
      `  },`,
      `});`,
      "",
    ].join("\n"),
  );
  await build("development", "src/drawer.tsx");
  const catalog = read("src/locales/messages.pot");
  for (const message of ["Lists", "Unread {count}"]) expect(catalog).toContain(`msgid ${JSON.stringify(message)}`);
  const code = await build("production", "src/drawer.tsx");
  expect(code).toContain(`.id("${messageId({ message: "Lists" })}"`);
  expect(code).not.toContain(JSON.stringify("Lists"));
});

test("a t from an unrelated function, or a screen key outside a route, is not extracted", async () => {
  write(
    "src/other.tsx",
    [
      `import { createFileRoute } from "flyck";`,
      `function t(message: string) { return message; }`,
      `const notRoute = (options: object) => options;`,
      `export const a = t("Plain helper");`,
      `export const b = notRoute({ screen: ({ t }: { t: (m: string) => string }) => t("Not a route") });`,
      `export const Route = createFileRoute("/x")({ component: () => null });`,
      "",
    ].join("\n"),
  );
  await build("development", "src/other.tsx");
  const catalog = read("src/locales/messages.pot");
  expect(catalog).not.toContain("Plain helper");
  expect(catalog).not.toContain("Not a route");
});

test("a route file importing only flyck still has its { t } messages extracted and rewritten", async () => {
  write(
    "src/tab.tsx",
    `import { createFileRoute } from "flyck";\nexport const Route = createFileRoute("/inbox")({ screen: ({ t }) => ({ title: t("Inbox") }) });\n`,
  );
  await build("development", "src/tab.tsx");
  expect(read("src/locales/messages.pot")).toContain(`msgid "Inbox"`);
  const code = await build("production", "src/tab.tsx");
  expect(code).toContain(`t.id("${messageId({ message: "Inbox" })}")`);
});

test("a header search placeholder function in route options translates with its { t }", async () => {
  write(
    "src/search.tsx",
    [
      `import { createFileRoute } from "flyck";`,
      `export const Route = createFileRoute("/search")({`,
      `  screen: { headerSearch: { param: "q", placeholder: ({ t }) => t("Search notes") } },`,
      `  screenOptions: ({ t }) => ({ title: t("Search"), headerSearch: { param: "q", placeholder: (args) => args.t("Find") } }),`,
      `});`,
      "",
    ].join("\n"),
  );
  await build("development", "src/search.tsx");
  for (const message of ["Search notes", "Search", "Find"])
    expect(read("src/locales/messages.pot")).toContain(`msgid "${message}"`);
});

test("quoted route option keys are extracted and rewritten like unquoted ones", async () => {
  write(
    "src/quoted.tsx",
    [
      `import { createFileRoute } from "flyck";`,
      `export const Route = createFileRoute("/quoted")({`,
      `  'screenOptions': ({ t }) => ({ title: t("Title"), "headerSearch": { param: "q", 'placeholder': ({ t }) => t("Look up") } }),`,
      `});`,
      "",
    ].join("\n"),
  );
  await build("development", "src/quoted.tsx");
  const catalog = read("src/locales/messages.pot");
  for (const message of ["Title", "Look up"]) expect(catalog).toContain(`msgid ${JSON.stringify(message)}`);
  const code = await build("production", "src/quoted.tsx");
  for (const message of ["Title", "Look up"]) {
    expect(code).toContain(`t.id("${messageId({ message })}")`);
    expect(code).not.toContain(JSON.stringify(message));
  }
});

test("each locale's plural and relative-time data is in its catalog chunk, not the startup bundle", async () => {
  const options = { ...OPTIONS, locales: ["en", "es", "fr"] };
  write(
    "src/app.ts",
    `import "virtual:flyck/i18n/intl";\nexport const loaders = {\n  es: () => import("virtual:flyck/i18n/catalog/es"),\n  fr: () => import("virtual:flyck/i18n/catalog/fr"),\n};\n`,
  );
  const bundle = await rolldown({
    input: join(root, "src/app.ts"),
    cwd: root,
    plugins: [i18nPlugin({ root, platform: "ios", mode: "development" }, options)],
    // Kept as imports, so each chunk shows which data files it loads.
    external: [/@formatjs\//],
    logLevel: "silent",
  });
  try {
    const { output } = await bundle.generate({ format: "esm" });
    const chunks = output.filter((item) => item.type === "chunk");
    const data = (code: string) =>
      [...code.matchAll(/locale-data\/([\w-]+)\.js/g)].map((match) => match[1]).sort((a, b) => a!.localeCompare(b!));
    const entry = chunks.find((chunk) => chunk.isEntry)!;
    const chunkFor = (locale: string) =>
      chunks.find((chunk) => !chunk.isEntry && chunk.moduleIds.some((id) => id.endsWith(`catalog/${locale}`)))!;
    // The polyfill core and the source locale's data, which untranslated messages fall back to.
    expect(entry.code).toMatch(/intl-pluralrules\/polyfill\.js/);
    expect(data(entry.code)).toEqual(["en", "en"]);
    expect(data(chunkFor("es").code)).toEqual(["es", "es"]);
    expect(data(chunkFor("fr").code)).toEqual(["fr", "fr"]);
  } finally {
    await bundle.close();
  }
});
