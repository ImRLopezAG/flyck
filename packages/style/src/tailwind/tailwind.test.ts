import { cva } from "class-variance-authority";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown, type Plugin } from "rolldown";
import { tv } from "tailwind-variants";
import { describe, expect, test } from "vite-plus/test";
import { compileClassName } from "../core/compile";
import { sharedStyles } from "../core/plugin";
import { resolveStyle } from "../core/resolve";
import { cn } from "./cn";
import tailwindPlugin from "./plugin";

const FIXTURE = new URL("../../test/__fixtures__/tailwind-app", import.meta.url).pathname;

/** Copies the fixture app so each build has its own root, and so tests can edit files. */
async function app() {
  const root = await mkdtemp(join(tmpdir(), "nitro-style-tw-"));
  await cp(FIXTURE, root, { recursive: true });
  return root;
}

async function build(root: string, platform: "ios" | "android") {
  const warnings: string[] = [];
  const plugins = tailwindPlugin({ root, platform });
  const bundle = await rolldown({
    input: join(root, "src/App.tsx"),
    plugins,
    external: [/^nitro-ui-renderer/, /^react/, /packages\/style\/(dist|src)\//],
    onLog(level, log) {
      if (level === "warn") warnings.push(log.message);
    },
  });
  const { output } = await bundle.generate({ format: "esm" });
  await bundle.close();
  // The generator pretty-prints; comparisons ignore whitespace.
  return { code: output[0].code.replace(/\s+/g, ""), warnings, plugins };
}

describe("Tailwind front end", () => {
  test("ios: classes resolve per platform, so the other platform's styles are absent from the bundle", async () => {
    const root = await app();
    const android = await build(root, "android");
    const ios = await build(await app(), "ios");
    expect(android.code).toContain('"fontWeight":"semibold"');
    expect(android.code).not.toContain('"fontWeight":"medium"');
    expect(android.code).not.toContain("ios:font-medium");
    expect(ios.code).toContain('"fontWeight":"medium"');
  });

  test("static classes are hoisted constants and conditional ones render through Styled", async () => {
    const { code } = await build(await app(), "ios");
    expect(code).toContain(
      'const__nitroStyle2={"layout":{"padding":20},"style":{"cornerRadius":14,"background":0x4f46e5ff}};',
    );
    expect(code).toContain("jsx(View,{...__nitroStyle2})");
    expect(code).toContain("jsx(Styled,{__c:View,__s:__nitroStyle1})");
    // The class table the runtime reads replaces the placeholder once every module is transformed.
    expect(code).not.toContain("__NITRO_STYLE_TABLE__");
    expect(code).toContain('"dark:bg-zinc-900":[{"when":[{"kind":"scheme","value":"dark"}]');
  });

  test("@theme, @utility and @variant in the app's stylesheet work as on the web", async () => {
    const root = await app();
    await build(root, "ios");
    const { sheet } = sharedStyles({ root, platform: "ios" }, "tailwind");
    const surface = compileClassName(sheet, "brand-surface");
    if (surface.kind !== "dynamic") throw new Error("expected dark-mode styles");
    const light = resolveStyle({ layers: surface.descriptor.layers, table: sheet.table, active: () => false });
    const dark = resolveStyle({ layers: surface.descriptor.layers, table: sheet.table, active: () => true });
    expect(light.native.style?.background).toBe(0x4f46e5ff);
    expect(dark.native.style?.background).toBe(0x000000ff);
  });

  test("safe-area utilities pad by the device's insets", async () => {
    const root = await app();
    await build(root, "ios");
    const { sheet } = sharedStyles({ root, platform: "ios" }, "tailwind");
    const compiled = compileClassName(sheet, "pt-safe pb-safe-or-4");
    if (compiled.kind !== "dynamic") throw new Error("expected safe-area styles to read the insets");
    expect(compiled.descriptor.deps.env).toBe(true);
    const notch = { top: 59, right: 0, bottom: 34, left: 0 };
    const resolved = resolveStyle({
      layers: compiled.descriptor.layers,
      table: sheet.table,
      active: () => true,
      env: { safeArea: notch },
    });
    expect(resolved.native.layout).toEqual({ paddingTop: 59, paddingBottom: 34 });
    const flat = resolveStyle({
      layers: compiled.descriptor.layers,
      table: sheet.table,
      active: () => true,
      env: { safeArea: { top: 0, right: 0, bottom: 0, left: 0 } },
    });
    expect(flat.native.layout).toEqual({ paddingTop: 0, paddingBottom: 16 });
  });

  test("grid warns that Nitro UI cannot render it, naming the file", async () => {
    const { warnings } = await build(await app(), "ios");
    expect(warnings).toContainEqual(
      expect.stringContaining(
        "src/App.tsx: `display: grid` is not supported by Nitro UI; use flex rows and columns (class `grid`)",
      ),
    );
    expect(warnings).toContainEqual(
      expect.stringContaining(
        "src/App.tsx: `grid-template-columns: repeat(2, minmax(0, 1fr))` is not supported by Nitro UI",
      ),
    );
  });

  test("editing a class while watching adds its styles to the table", async () => {
    const root = await app();
    const { plugins } = await build(root, "ios");
    const file = join(root, "src/App.tsx");
    const source = await readFile(file, "utf8");
    await writeFile(file, source.replace("card-pad rounded-card", "card-pad rounded-card mt-7"));
    const front = (plugins as Plugin[]).find((plugin) => plugin.name === "nitro-style:tailwind")!;
    await (front.watchChange as (id: string, change: { event: string }) => Promise<void>)(file, { event: "update" });
    const { sheet } = sharedStyles({ root, platform: "ios" }, "tailwind");
    expect(compileClassName(sheet, "mt-7")).toMatchObject({ kind: "static", native: { layout: { marginTop: 28 } } });
  });

  test("cn() merges conflicting classes, and cva and tailwind-variants produce class lists the table resolves", async () => {
    const hidden = false as boolean;
    expect(cn("p-2 text-sm", hidden && "hidden", ["p-4", { "ios:font-medium": true }])).toBe(
      "text-sm p-4 ios:font-medium",
    );
    const button = cva("rounded-card p-4", { variants: { tone: { brand: "bg-brand", dark: "bg-zinc-900" } } });
    const badge = tv({ base: "rounded-card", variants: { size: { sm: "p-2", lg: "p-4" } } });
    expect(button({ tone: "brand" })).toBe("rounded-card p-4 bg-brand");
    expect(badge({ size: "sm" })).toBe("rounded-card p-2");
    const root = await app();
    await build(root, "ios");
    const { sheet } = sharedStyles({ root, platform: "ios" }, "tailwind");
    expect(compileClassName(sheet, button({ tone: "brand" }))).toMatchObject({
      kind: "static",
      native: { layout: { padding: 16 }, style: { cornerRadius: 14, background: 0x4f46e5ff } },
    });
  });
});
