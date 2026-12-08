import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { encodeCatalog, sameCatalog } from "../core/storage";
import { createCoordinator } from "./coordinator";
import { renderCatalog } from "./virtualConfig";

const calls = vi.hoisted(() => ({ extract: [] as string[], readCatalog: [] as string[], poParse: 0 }));

vi.mock("../extract/extract", async (importOriginal) => {
  const original = await importOriginal<typeof import("../extract/extract")>();
  return {
    ...original,
    extract: (...args: Parameters<typeof original.extract>) => {
      calls.extract.push(args[1]);
      return original.extract(...args);
    },
  };
});

vi.mock("gettext-parser", async (importOriginal) => {
  const original = await importOriginal<typeof import("gettext-parser")>();
  return {
    ...original,
    po: {
      ...original.po,
      parse: (...args: Parameters<typeof original.po.parse>) => {
        calls.poParse++;
        return original.po.parse(...args);
      },
    },
  };
});

vi.mock("../core/catalog-io", async (importOriginal) => {
  const original = await importOriginal<typeof import("../core/catalog-io")>();
  return {
    ...original,
    readCatalog: (...args: Parameters<typeof original.readCatalog>) => {
      calls.readCatalog.push(args[0]);
      return original.readCatalog(...args);
    },
  };
});

const OPTIONS = {
  sourceLocale: "en",
  locales: ["en", "es", "fr"],
  catalogsDir: "./locales",
  include: ["src/**/*.tsx"],
};
let root: string;

const screen = (message: string) =>
  `import { useT } from "@flyck/i18n";\nexport function S() {\n  const t = useT();\n  return t(${JSON.stringify(message)});\n}\n`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-i18n-cache-"));
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src/a.tsx"), screen("Hello"));
  writeFileSync(join(root, "src/b.tsx"), screen("Bye"));
  calls.extract.length = 0;
  calls.readCatalog.length = 0;
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test("extraction is cached per file by content, and an edit re-extracts only that file", async () => {
  const coordinator = createCoordinator({ root, options: OPTIONS as never });
  await coordinator.extract();
  expect(calls.extract.sort()).toEqual(["src/a.tsx", "src/b.tsx"]);

  calls.extract.length = 0;
  await coordinator.extract();
  expect(calls.extract).toEqual([]);

  writeFileSync(join(root, "src/b.tsx"), screen("See you"));
  const result = await coordinator.extract();
  expect(calls.extract).toEqual(["src/b.tsx"]);
  expect(result.report.added.length + result.report.obsolete.length).toBeGreaterThan(0);
});

test("a deleted file drops out of the cache and its messages out of the scan", async () => {
  const coordinator = createCoordinator({ root, options: OPTIONS as never });
  await coordinator.extract();
  rmSync(join(root, "src/b.tsx"));
  const result = await coordinator.extract();
  expect(result.sources.map((path) => path.slice(root.length))).toEqual(["/src/a.tsx"]);
  expect(result.report.obsolete.length).toBe(1);
});

test("each locale module reuses the parsed source catalog until the file changes", async () => {
  const coordinator = createCoordinator({ root, options: OPTIONS as never });
  await coordinator.extract();
  const { source, targets } = coordinator.files;
  calls.readCatalog.length = 0;

  for (const target of targets) renderCatalog(target, false, source);
  renderCatalog(source, true);
  // Each target catalog once; the source once in all.
  expect(calls.readCatalog.filter((path) => path === source.path)).toHaveLength(1);

  writeFileSync(join(root, "src/a.tsx"), screen("Hello there"));
  await coordinator.extract();
  // A rewrite with a later mtime invalidates it.
  const later = new Date(Date.now() + 5000);
  utimesSync(source.path, later, later);
  calls.readCatalog.length = 0;
  expect(renderCatalog(source, true)).toContain("Hello there");
  expect(calls.readCatalog).toEqual([source.path]);
});

test("sameCatalog accepts identical bytes without parsing, and still compares by content otherwise", () => {
  const encoded = encodeCatalog({ locale: "en", messages: {} } as never);
  calls.poParse = 0;
  expect(sameCatalog(encoded, encoded)).toBe(true);
  expect(calls.poParse).toBe(0);
  expect(sameCatalog(`${encoded}\n`, encoded)).toBe(true);
  expect(sameCatalog(undefined, encoded)).toBe(false);
});
