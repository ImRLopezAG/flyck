import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileFunction } from "node:vm";
import { rolldown, type OutputChunk, type OutputOptions, type Plugin } from "rolldown";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { currentCatalog } from "./catalog";
import { createRouteGenerator } from "./generate";
import flyck from "./index";
import { defaultOptions } from "./options";
import { isLazyKey, routeIdOf } from "./scan";

const fixture = join(import.meta.dirname, "__fixtures__/platform");
let root: string;
const tree = () => readFileSync(join(root, "src/routeTree.gen.ts"), "utf8");
const routes = (path: string) => join(root, "src/routes", path);

/** A `.lazy` file whose evaluation is visible: it records itself on a global when it runs. */
const lazyFile = (id: string, name: string, heavy = "../-heavy") =>
  [
    `import { createLazyFileRoute } from "flyck";`,
    `import { heavy } from ${JSON.stringify(heavy)};`,
    `(globalThis as any).__evaluated.push(${JSON.stringify(name)});`,
    `export const Route = createLazyFileRoute(${JSON.stringify(id)})({`,
    `  component: () => heavy(${JSON.stringify(name)}),`,
    `});`,
    ``,
  ].join("\n");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-lazy-"));
  cpSync(fixture, root, { recursive: true });
  writeFileSync(routes("notes/$id.lazy.tsx"), lazyFile("/notes/$id", "notes"));
  // A dependency only the lazy screens import, so it must defer with them.
  writeFileSync(
    routes("-heavy.ts"),
    `(globalThis as any).__evaluated.push("heavy");\nexport const heavy = (name: string) => "screen " + name;\n`,
  );
  writeFileSync(routes("settings/haptics.lazy.ios.tsx"), lazyFile("/settings/haptics", "haptics-ios"));
  // A route with a .lazy file only: the generator declares the route itself.
  writeFileSync(routes("about.lazy.tsx"), lazyFile("/about", "about", "./-heavy"));
});
afterEach(() => {
  delete (globalThis as { __evaluated?: string[] }).__evaluated;
  rmSync(root, { recursive: true, force: true });
});

describe("lazy route keys", () => {
  test("a .lazy file names its route's id, and [lazy] escapes the suffix", () => {
    expect(routeIdOf("notes/$id.lazy")).toBe("/notes/$id");
    expect(routeIdOf("posts/route.lazy")).toBe("/posts");
    expect(routeIdOf("posts/index.lazy")).toBe("/posts/");
    expect(isLazyKey("notes/$id.lazy")).toBe(true);
    expect(isLazyKey("notes/[lazy]")).toBe(false);
    expect(isLazyKey("lazy")).toBe(false);
  });
});

describe("generated tree", () => {
  test("loads a .lazy file through route.lazy from the routes folder, not the mirror", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    const flat = tree().replace(/\s+/g, "");
    expect(flat).toContain(".lazy(()=>import('./routes/notes/$id.lazy').then((d)=>d.Route,),)");
    expect(flat).toContain(".lazy(()=>import('./routes/settings/haptics.lazy').then((d)=>d.Route,),)");
    expect(tree()).not.toContain("node_modules/.cache");
    expect(tree()).not.toContain("@tanstack/react-router");
    // The route keeps one id and one entry in the typed tree.
    expect(tree()).not.toContain("/lazy'");
    expect(tree().match(/'\/notes\/\$id': \{/g)).toHaveLength(1);
  });

  test("the lazy files are not platform-checked as routes, and are listed beside their route", async () => {
    // haptics has an iOS route only; its iOS-only .lazy file adds no second platform error.
    writeFileSync(routes("settings/haptics.android.tsx"), readFileSync(routes("settings/haptics.ios.tsx")));
    await createRouteGenerator(root, { ...defaultOptions, platformRoutes: "error" }).run();
    expect(tree()).not.toMatch(/VariantsAgree<\s*typeof \w*Lazy/);
    const notes = currentCatalog().routes?.find((route) => route.id === "/notes/$id" && route.slot === undefined);
    expect(notes?.files).toEqual({ ios: "src/routes/notes/$id.ios.tsx", android: "src/routes/notes/$id.android.tsx" });
    expect(notes?.lazyFiles).toEqual({ shared: "src/routes/notes/$id.lazy.tsx" });
  });

  test("rejects a platform-only lazy screen without a route on the other platform", async () => {
    writeFileSync(routes("orphan.lazy.ios.tsx"), lazyFile("/orphan", "orphan", "./-heavy"));
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow("orphan.lazy needs a route file");
  });

  test("an empty .lazy file is scaffolded with createLazyFileRoute", async () => {
    const generator = createRouteGenerator(root, defaultOptions);
    await generator.run();
    const file = routes("notes/$id.lazy.tsx");
    writeFileSync(file, "");
    await generator.run({ type: "create", path: file });
    expect(readFileSync(file, "utf8")).toContain(`createLazyFileRoute("/notes/$id")({`);
  });
});

/**
 * `flyck` resolved to router-core's own route classes and the real `createLazyFileRoute`, so the
 * bundle runs without the native runtime.
 */
const flyckStub = (): Plugin => ({
  name: "test:flyck-stub",
  resolveId(source) {
    return source === "flyck" ? "\0flyck-stub" : null;
  },
  load(id) {
    if (id !== "\0flyck-stub") return null;
    const core = JSON.stringify(createRequire(import.meta.url).resolve("@tanstack/router-core"));
    const lazy = JSON.stringify(join(import.meta.dirname, "../router/lazyRoute.ts"));
    return [
      `import { BaseRoute, BaseRootRoute, notFound } from ${core};`,
      `export const createFileRoute = () => (options) => new BaseRoute(options);`,
      `export const createRootRoute = (options) => new BaseRootRoute(options);`,
      `export { notFound };`,
      `export { createLazyFileRoute } from ${lazy};`,
    ].join("\n");
  },
});

/** The three shapes Nitro UI 0.6 emits: the dev server, the IIFE release and the split release. */
const NITRO_OUTPUTS: [string, OutputOptions][] = [
  ["dev server (esm, one chunk)", { format: "esm", codeSplitting: false }],
  ["release (iife)", { format: "iife", name: "NitroExample" }],
  [
    "release with static framework (cjs chunks)",
    { format: "cjs", dynamicImportInCjs: false, strictExecutionOrder: true, chunkFileNames: "[name]-[hash].js" },
  ],
];

/** Evaluates a build as Hermes would: one script, chunks behind the static framework's loader. */
function evaluate(chunks: OutputChunk[], format: OutputOptions["format"]) {
  for (const chunk of chunks) expect(chunk.code).not.toMatch(/\bimport\s*\(/);
  if (format === "cjs") {
    const cache = new Map<string, { exports: Record<string, unknown> }>();
    const require = (id: string): Record<string, unknown> => {
      const cached = cache.get(id);
      if (cached !== undefined) return cached.exports;
      const chunk = chunks.find((candidate) => `./${candidate.fileName}` === id);
      if (chunk === undefined) throw new Error(`Missing chunk ${id}`);
      const module = { exports: {} as Record<string, unknown> };
      cache.set(id, module);
      compileFunction(chunk.code, ["require", "module", "exports"])(require, module, module.exports);
      return module.exports;
    };
    const entry = chunks.find((chunk) => chunk.isEntry)!;
    const exported = require(`./${entry.fileName}`);
    return "default" in exported ? exported.default : exported;
  }
  expect(chunks).toHaveLength(1);
  const code = chunks[0]!.code;
  if (format === "iife") return compileFunction(`${code}\nreturn NitroExample;`)();
  return compileFunction(code.replace(/^export \{ (\w+) as default \};?$/m, "return $1;"))();
}

describe("Nitro bundle output", () => {
  for (const platform of ["ios", "android"] as const) {
    for (const [name, output] of NITRO_OUTPUTS) {
      test(`${platform}, ${name}: screen code and its own imports evaluate on first load only`, async () => {
        const build = await rolldown({
          input: join(root, "src/app.ts"),
          cwd: root,
          plugins: [flyckStub(), ...flyck({ root, platform, mode: "production" }, {})],
          external: [/^flyck\//, /^@flyck\//, /^react/],
          platform: "neutral",
        });
        const { output: chunks } = await build.generate(output);
        await build.close();
        const evaluated: string[] = [];
        (globalThis as { __evaluated?: string[] }).__evaluated = evaluated;
        type LazyRoute = { options: { id: string }; lazyFn?: () => Promise<{ options: Record<string, unknown> }> };
        const routeTree = evaluate(chunks as OutputChunk[], output.format) as { children: LazyRoute[] };
        const route = (id: string) => routeTree.children.find((child) => child.options.id === id)!;
        expect(evaluated).toEqual([]);

        const notes = route("/notes/$id");
        const loaded = await notes.lazyFn!();
        expect(loaded.options.id).toBe("/notes/$id");
        expect((loaded.options.component as () => string)()).toBe("screen notes");
        expect(evaluated).toEqual(["heavy", "notes"]);

        // Each platform resolves its own .lazy variant; Android has none and keeps the route as is.
        const haptics = route("/settings/haptics");
        const variant = await haptics.lazyFn!();
        expect(variant.options.id).toBe("/settings/haptics");
        if (platform === "ios") expect(evaluated).toEqual(["heavy", "notes", "haptics-ios"]);
        else expect(variant.options.component).toBeUndefined();

        const about = await route("/about").lazyFn!();
        expect((about.options.component as () => string)()).toBe("screen about");
      });
    }
  }
});
