import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { readTsconfigPaths } from "../plugin/tsconfigPaths";
import { applyRoutesDirectory, doctorConventions, planTsconfig } from "./conventions";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const options = () => parseOptions(readPluginEntry(root));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-conventions-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: folder layout", () => {
  test("--routes writes routesDirectory and creates the folder under srcDirectory, idempotently", () => {
    const written = applyRoutesDirectory(root, "app");
    expect(written).toEqual([join(root, "app.json"), join(root, "src/app")]);
    expect(options().routesDirectory).toBe("app");
    expect(options().linking?.schemes).toEqual(["myapp"]);
    expect(existsSync(join(root, "src/app"))).toBe(true);
    expect(applyRoutesDirectory(root, "app")).toEqual([]);
  });

  test("the template's tsconfig already has moduleSuffixes and the @/* alias, so setup leaves it alone", () => {
    expect(planTsconfig(root, options())).toBeUndefined();
    expect(readTsconfigPaths(root)[0]).toMatchObject({ prefix: "@/", targets: [join(root, "src/*")] });
  });

  test("setup adds the @/* alias for srcDirectory next to moduleSuffixes, keeping the rest", () => {
    const path = join(root, "tsconfig.json");
    writeFileSync(path, '{\n  // app settings\n  "compilerOptions": {\n    "strict": true\n  }\n}\n');
    runSetup(root, parseOptions({ srcDirectory: "source" }));
    const text = readFileSync(path, "utf8");
    expect(text).toContain("// app settings");
    expect(text).toContain('"strict": true');
    expect(text).toContain('"moduleSuffixes": [".ios", ".android", ""]');
    expect(readTsconfigPaths(root)[0]).toMatchObject({ prefix: "@/", targets: [join(root, "source/*")] });
    expect(planTsconfig(root, parseOptions({ srcDirectory: "source" }))).toBeUndefined();
  });

  test("setup adds compilerOptions to a tsconfig that has none", () => {
    writeFileSync(join(root, "tsconfig.json"), '{ "include": ["src"] }\n');
    const plan = planTsconfig(root, options())!;
    writeFileSync(plan.path, plan.text);
    expect(readTsconfigPaths(root)[0]?.targets).toEqual([join(root, "src/*")]);
  });

  test("setup keeps paths inherited through extends, which its own paths would replace", () => {
    writeFileSync(
      join(root, "tsconfig.base.json"),
      '{ "compilerOptions": { "paths": { "~/*": ["./lib/*"] }, "moduleSuffixes": [".ios", ""] } }\n',
    );
    writeFileSync(join(root, "tsconfig.json"), '{ "extends": "./tsconfig.base.json", "compilerOptions": {} }\n');
    expect(planTsconfig(root, options())).toBeUndefined();
  });

  test("a commented-out paths key doesn't count as set", () => {
    writeFileSync(
      join(root, "tsconfig.json"),
      '{\n  "compilerOptions": {\n    "moduleSuffixes": [".ios", ""]\n    // "paths": {}\n  }\n}\n',
    );
    const plan = planTsconfig(root, options())!;
    writeFileSync(plan.path, plan.text);
    expect(readTsconfigPaths(root)[0]?.targets).toEqual([join(root, "src/*")]);
  });
});

describe("flyck doctor: folder layout", () => {
  test("warns about near-miss convention names under srcDirectory", () => {
    mkdirSync(join(root, "src/task"), { recursive: true });
    writeFileSync(join(root, "src/themes.ts"), "export default {};\n");
    writeFileSync(join(root, "src/flag.ts"), "export default {};\n");
    const warnings = doctorConventions(root, options());
    expect(warnings).toHaveLength(3);
    expect(warnings.join("\n")).toMatch(/src\/themes\.ts looks like theme\.ts/);
    expect(warnings.join("\n")).toMatch(/src\/flag\.ts looks like flags\.ts/);
    expect(warnings.join("\n")).toMatch(/src\/task looks like tasks/);
  });

  test("says nothing about a near miss the app configured on purpose", () => {
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "src/themes.ts"), "export default {};\n");
    expect(doctorConventions(root, parseOptions({ themeEntry: "themes.ts" }))).toEqual([]);
  });

  test("warns about a route file that routeFileIgnorePattern hides, not about colocated modules", () => {
    mkdirSync(join(root, "src/routes/notes/modules"), { recursive: true });
    writeFileSync(join(root, "src/routes/notes/modules/Card.tsx"), "export const Card = 1;\n");
    writeFileSync(
      join(root, "src/routes/notes/modules/detail.tsx"),
      'export const Route = createFileRoute("/notes/detail")({});\n',
    );
    const warnings = doctorConventions(root, parseOptions({ routeFileIgnorePattern: "(^|/)modules(/|$)" }));
    expect(warnings).toEqual([
      "src/routes/notes/modules/detail.tsx defines a route, but routeFileIgnorePattern keeps it out of the route tree.",
    ]);
  });
});
