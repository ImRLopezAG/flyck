import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import plugin, {
  linkedModules,
  moduleEntry,
  parseOptions,
  planModules,
  prepareModules,
  scanImports,
  scanSource,
  writeModules,
} from "./index";

const packageRoot = new URL("..", import.meta.url).pathname;
const apps: string[] = [];

/** An app folder that installs this package, with `modules` as its app.json list. */
function app(modules: string[] | undefined, pluginEntry?: unknown, files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "flyck-device-"));
  apps.push(root);
  mkdirSync(join(root, "node_modules/@flyck"), { recursive: true });
  symlinkSync(packageRoot, join(root, "node_modules/@flyck/device"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app", dependencies: { "@flyck/device": "*" } }));
  const bundler = pluginEntry === undefined ? {} : { bundler: { plugins: [pluginEntry] } };
  writeFileSync(
    join(root, "app.json"),
    JSON.stringify({ name: "App", ...(modules ? { modules } : {}), ...bundler }, null, 2),
  );
  for (const [path, code] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), code);
  }
  return root;
}

function resolve(root: string, source: string): string | undefined {
  const errors: string[] = [];
  const instance = plugin({ root });
  (instance.buildStart as (this: unknown, input: unknown) => void).call(
    { addWatchFile() {} },
    { input: "src/index.tsx" },
  );
  const hook = instance.resolveId as (this: unknown, source: string) => unknown;
  try {
    hook.call(
      {
        error: (message: string) => {
          throw new Error(message);
        },
      },
      source,
    );
  } catch (error) {
    errors.push((error as Error).message);
  }
  return errors[0];
}

afterEach(() => {
  for (const root of apps.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("linkedModules", () => {
  it("finds the device modules app.json lists", () => {
    const root = app(["Modules/*", moduleEntry("audio"), moduleEntry("haptics")]);
    expect([...linkedModules(root)].sort()).toEqual(["audio", "haptics"]);
  });

  it("links none by default", () => {
    expect(linkedModules(app(undefined)).size).toBe(0);
  });
});

describe("plugin", () => {
  it("lets a linked module through, with its subpaths", () => {
    const root = app([moduleEntry("audio")]);
    expect(resolve(root, "@flyck/device/audio")).toBeUndefined();
    expect(resolve(root, "@flyck/device/audio/ui")).toBeUndefined();
    expect(resolve(root, "react")).toBeUndefined();
  });

  it("fails the build for a module the app imports but does not link", () => {
    const root = app([moduleEntry("haptics")]);
    expect(resolve(root, "@flyck/device/audio/ui")).toContain(
      "imports @flyck/device/audio, but its native module is not linked",
    );
  });

  it("rejects bad options", () => {
    expect(() => plugin({ root: app(undefined) }, { modules: ["camera"] })).toThrow('unknown module "camera"');
    expect(() => plugin({ root: app(undefined) }, { module: [] })).toThrow('unknown option "module"');
  });
});

describe("parseOptions", () => {
  it("accepts location and names it in the list of modules", () => {
    expect(parseOptions({ modules: ["review", "location"] }).modules).toEqual(["location", "review"]);
    expect(() => parseOptions({ modules: ["gps"] })).toThrow(/image-picker, location, maps, nfc, review/);
  });

  it("defaults to auto and sorts a list", () => {
    expect(parseOptions(undefined)).toEqual({ modules: "auto", strict: false });
    expect(parseOptions({ modules: ["review", "audio"], strict: true })).toEqual({
      modules: ["audio", "review"],
      strict: true,
    });
  });

  it("accepts file-system and names it in the list of modules", () => {
    expect(parseOptions({ modules: ["review", "file-system"] }).modules).toEqual(["file-system", "review"]);
    expect(() => parseOptions({ modules: ["files"] })).toThrow(/use audio, bluetooth, clipboard, file-system, haptics/);
  });
});

describe("scanSource", () => {
  it("finds subpath imports, flyck/device helpers and dynamic imports", () => {
    const code = `
      import { useVoicePlayer } from "@flyck/device/audio";
      import { VoiceNote } from "@flyck/device/audio/ui";
      import { haptics, useClipboard as clip, type PickedMedia } from "flyck/device";
      const lazy = () => import("@flyck/device/review");
    `;
    expect([...scanSource(code)].sort()).toEqual(["audio", "clipboard", "haptics", "review"]);
  });

  it("finds the file-system subpath", () => {
    expect([...scanSource('import { readText, paths } from "@flyck/device/file-system";')]).toEqual(["file-system"]);
  });

  it("finds the location subpath", () => {
    expect([...scanSource('import { getCurrentPosition } from "@flyck/device/location";')]).toEqual(["location"]);
  });

  it("ignores type-only imports and comments", () => {
    const code = `
      import type { PickedMedia } from "flyck/device";
      import { type PickOptions } from "flyck/device";
      export type { VoiceRecording } from "@flyck/device/audio";
      // import { review } from "flyck/device";
      /* import { haptics } from "@flyck/device/haptics"; */
      const url = "https://example.com"; import { imagePicker } from "flyck/device";
    `;
    expect([...scanSource(code)]).toEqual(["image-picker"]);
  });

  it("parses the cases a pattern scan got wrong", () => {
    const code = `
      import type { A } from "x";
      const audio = require("@flyck/device/audio");
      const note = "see // here"; import { haptics } from "flyck/device";
      const importantThing = 1; const exportedThing = { review: importantThing };
      const s = 'import { clipboard } from "flyck/device"';
      import { type PickOptions } from "flyck/device";
      export { review as r } from "flyck/device";
    `;
    expect([...scanSource(code, "a.ts")].sort()).toEqual(["audio", "haptics", "review"]);
  });

  it("links nothing for a bare flyck/device import, and a module for a bare subpath import", () => {
    expect([...scanSource('import "flyck/device";')]).toEqual([]);
    expect([...scanSource('import "@flyck/device/haptics";')]).toEqual(["haptics"]);
  });

  it("treats a namespace import of flyck/device as every helper", () => {
    expect([...scanSource('import * as device from "flyck/device";')].sort()).toEqual([
      "clipboard",
      "haptics",
      "image-picker",
      "review",
    ]);
  });
});

describe("scanImports", () => {
  it("walks the app's source and skips node_modules and native folders", () => {
    const root = app(undefined, undefined, {
      "src/a.ts": 'import { haptics } from "flyck/device";',
      "src/b.tsx": 'import { haptics } from "flyck/device";',
      "android/x.ts": 'import "@flyck/device/audio";',
      "src/types.d.ts": 'import "@flyck/device/review";',
    });
    expect([...scanImports(root)]).toEqual([["haptics", ["src/a.ts", "src/b.tsx"]]]);
  });
});

describe("planModules", () => {
  it("auto links exactly what the code uses", () => {
    const plan = planModules({ modules: "auto", strict: false }, ["haptics", "audio"], ["audio", "review"]);
    expect(plan).toMatchObject({ target: ["audio", "haptics"], added: ["haptics"], removed: ["review"], errors: [] });
  });

  it("an explicit list wins and warns about unused entries", () => {
    const plan = planModules({ modules: ["audio", "review"], strict: false }, ["audio"], []);
    expect(plan).toMatchObject({
      target: ["audio", "review"],
      added: ["audio", "review"],
      unusedDeclared: ["review"],
      errors: [],
    });
    expect(plan.warnings[0]).toContain('"review" is in the plugin\'s "modules" but nothing imports it');
  });

  it("an import the list leaves out is an error, and strict mode fails unused entries too", () => {
    expect(planModules({ modules: ["audio"], strict: false }, ["haptics"], []).errors[0]).toContain(
      'imports @flyck/device/haptics, but the plugin\'s "modules" leaves it out',
    );
    const strict = planModules({ modules: ["audio", "review"], strict: true }, ["audio"], []);
    expect(strict.errors).toHaveLength(1);
    expect(strict.warnings).toHaveLength(0);
  });
});

describe("writeModules", () => {
  it("replaces only the top-level modules value", () => {
    const text = '{\n  "name": "A",\n  "modules": ["Modules/*"],\n  "x": { "modules": [1] }\n}\n';
    expect(writeModules(text, ["Modules/*", "node_modules/@flyck/device/audio"])).toBe(
      '{\n  "name": "A",\n  "modules": [\n    "Modules/*",\n    "node_modules/@flyck/device/audio"\n  ],\n  "x": { "modules": [1] }\n}\n',
    );
  });

  it("adds modules when app.json has none", () => {
    expect(JSON.parse(writeModules('{\n  "name": "A"\n}', ["Modules/*"]))).toEqual({
      modules: ["Modules/*"],
      name: "A",
    });
  });
});

describe("prepareModules", () => {
  const sources = {
    "src/chat.tsx": 'import { useVoicePlayer } from "@flyck/device/audio";\nimport { haptics } from "flyck/device";',
  };

  it("auto syncs the device entries and keeps the others", () => {
    const root = app(["Modules/*", moduleEntry("review")], ["@flyck/device/plugin", { modules: "auto" }], sources);
    const result = prepareModules(root);
    expect(result.errors).toEqual([]);
    expect(result.lines.join("\n")).toContain("added: audio, haptics");
    expect(result.lines.join("\n")).toContain("removed: review");
    expect(JSON.parse(readFileSync(join(root, "app.json"), "utf8")).modules).toEqual([
      "Modules/*",
      moduleEntry("audio"),
      moduleEntry("haptics"),
    ]);
    expect([...linkedModules(root)].sort()).toEqual(["audio", "haptics"]);
    expect(JSON.parse(readFileSync(join(root, ".nitro/flyck-device-modules.json"), "utf8"))).toMatchObject({
      used: ["audio", "haptics"],
      linked: ["audio", "haptics"],
    });
  });

  it("check mode writes nothing and reports drift", () => {
    const root = app(["Modules/*"], "@flyck/device/plugin", sources);
    const result = prepareModules(root, { check: true });
    expect(result.errors).toEqual(['app.json "modules" is out of date; run flyck prepare.']);
    expect(result.written).toEqual([]);
  });

  it("strict mode refuses a list that does not match the code", () => {
    const root = app([], ["@flyck/device/plugin", { modules: ["audio", "haptics", "review"], strict: true }], sources);
    const result = prepareModules(root);
    expect(result.errors).toHaveLength(1);
    expect(result.lines).toContain("  unused but declared: review");
    expect(JSON.parse(readFileSync(join(root, "app.json"), "utf8")).modules).toEqual([]);
  });

  it("does nothing for an app without the plugin", () => {
    expect(prepareModules(app(["Modules/*"]))).toEqual({ lines: [], errors: [], written: [] });
  });
});

describe("bundling", () => {
  /** Bundles the app's `src/index.tsx` with `instance`, returning the warnings and the error, if any. */
  async function bundle(root: string, instance: ReturnType<typeof plugin>) {
    const { rolldown } = await import("rolldown");
    const warnings: string[] = [];
    try {
      const build = await rolldown({
        input: join(root, "src/index.tsx"),
        cwd: root,
        external: [/^flyck\//],
        plugins: [instance],
        onLog: (level, log) => void (level === "warn" && warnings.push(log.message)),
      });
      await build.generate({ format: "esm" });
      return { warnings, error: undefined };
    } catch (error) {
      return { warnings, error: (error as Error).message };
    }
  }

  it("warns in development that a flyck/device helper is not linked, and fails a release build", async () => {
    const root = app(["Modules/*"], "@flyck/device/plugin", {
      "src/index.tsx": 'import { haptics } from "flyck/device";\nhaptics.impact();',
    });
    const dev = await bundle(root, plugin({ root, mode: "development" }));
    expect(dev.error).toBeUndefined();
    expect(dev.warnings.join("\n")).toContain("imports @flyck/device/haptics, but its native module is not linked");
    expect(JSON.parse(readFileSync(join(root, ".nitro/flyck-device-modules.json"), "utf8"))).toMatchObject({
      used: ["haptics"],
      linked: [],
      needsPrepare: true,
    });
    expect((await bundle(root, plugin({ root, mode: "production" }))).error).toContain("Run flyck prepare");
  });

  it("says a rebuild is needed when an API's first import appears or its last one goes away", async () => {
    const root = app([moduleEntry("review")], "@flyck/device/plugin", {
      "src/index.tsx":
        'import { review } from "flyck/device";\nimport { linked } from "virtual:flyck/device/modules";\nconsole.log(review, linked);',
    });
    const instance = plugin({ root, mode: "development" });
    expect((await bundle(root, instance)).warnings).toEqual([]);
    writeFileSync(join(root, "src/index.tsx"), 'import { haptics } from "flyck/device";\nconsole.log(haptics);');
    const warnings = (await bundle(root, instance)).warnings.join("\n");
    expect(warnings).toContain("native rebuild needed: the app now uses @flyck/device/haptics");
    expect(warnings).toContain("nothing imports @flyck/device/review anymore");
  });

  it("leaves unused declared modules to flyck prepare, since a test bundle sees part of the app", async () => {
    const root = app([moduleEntry("review")], ["@flyck/device/plugin", { modules: ["review"], strict: true }], {
      "src/index.tsx": "console.log(1);",
    });
    expect(await bundle(root, plugin({ root, mode: "production" }))).toEqual({ warnings: [], error: undefined });
  });
});
