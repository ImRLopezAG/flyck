import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseAst } from "rolldown/parseAst";
import { afterEach, describe, expect, it } from "vite-plus/test";
import flyck from "./index";
import { HOT_RUNTIME, routeHotPlugin, valueExports } from "./routeHot";

const root = "/app";
const routes = "/app/src/routes";
type Transform = (code: string, id: string) => { code: string; map: null } | null;
const transform = (code: string, id: string) =>
  (routeHotPlugin(root, routes).transform as unknown as Transform)(code, id);

const exportsOf = (code: string) => valueExports(parseAst(code, { lang: "tsx" }));

describe("valueExports", () => {
  it("names value exports and leaves type-only ones out", () => {
    expect(
      exportsOf(`
        export const Route = createFileRoute("/")({});
        export type Props = { a: string };
        export interface Shape { b: number }
        export type { Other } from "./other";
        declare const x: number;
      `),
    ).toEqual(["Route"]);
  });

  it("counts functions, specifiers, defaults and re-exports", () => {
    expect(exportsOf("export function helper() {}")).toEqual(["helper"]);
    expect(exportsOf("const Route = 1; export { Route };")).toEqual(["Route"]);
    expect(exportsOf("export default function Screen() {}")).toEqual(["default"]);
    expect(exportsOf('export * from "./x";')).toEqual(["*"]);
    expect(exportsOf("export const { a, b } = value;")).toEqual(["*"]);
    expect(exportsOf("export enum Kind { A }")).toEqual(["Kind"]);
  });
});

describe("routeHotPlugin", () => {
  const route =
    'import { createFileRoute } from "flyck";\nexport const Route = createFileRoute("/notes")({ component: Notes });\nfunction Notes() { return null; }\n';

  it("makes a route file that exports only Route accept its own updates", () => {
    const result = transform(route, `${routes}/notes.tsx`)!;
    // The file's own code stays first and unchanged, so its line numbers stay right.
    expect(result.code.startsWith(route)).toBe(true);
    expect(result.map).toBeNull();
    expect(result.code).toContain(`from "${HOT_RUNTIME}"`);
    expect(result.code).toContain('__flyckTrackRouteModule("src/routes/notes.tsx", Route);');
    expect(result.code).toContain("import.meta.hot.accept(");
    expect(() => parseAst(result.code, { lang: "tsx" })).not.toThrow();
  });

  it("covers platform variants, slot routes and the root route", () => {
    for (const file of ["notes.ios.tsx", "@player/queue.tsx", "__root.tsx", "_tabs/index.ts"]) {
      expect(transform(route, `${routes}/${file}`)?.code).toContain("import.meta.hot.accept(");
    }
  });

  it("keeps type exports next to Route", () => {
    expect(transform(`${route}export type NotesSearch = { q: string };\n`, `${routes}/notes.tsx`)).not.toBeNull();
  });

  it("leaves files that export more than Route to the full reload", () => {
    expect(transform(`${route}export const helper = 1;\n`, `${routes}/notes.tsx`)).toBeNull();
    expect(transform('export { Route } from "./shared";', `${routes}/notes.tsx`)).toBeNull();
    expect(transform("const other = {}; export { other as Route };", `${routes}/notes.tsx`)).toBeNull();
    expect(transform(`${route}export default Notes;\n`, `${routes}/notes.tsx`)).toBeNull();
    expect(transform(`${route}export * from "./shared";\n`, `${routes}/notes.tsx`)).toBeNull();
  });

  it("leaves files outside the routes folder, non-route modules and unparsable files alone", () => {
    expect(transform(route, "/app/src/components/notes.tsx")).toBeNull();
    expect(transform(route, "/app/src/routeTree.gen.ts")).toBeNull();
    expect(transform(route, "/app/src/routes-old/notes.tsx")).toBeNull();
    expect(transform(route, `${routes}/notes.css`)).toBeNull();
    expect(transform("export const helper = 1;\n", `${routes}/-helpers.ts`)).toBeNull();
    expect(transform("export const Route = (", `${routes}/notes.tsx`)).toBeNull();
  });
});

describe("flyck() route hot updates", () => {
  let cleanup: string[] = [];
  afterEach(() => {
    for (const path of cleanup) rmSync(path, { recursive: true, force: true });
    cleanup = [];
  });

  function pluginNames(mode?: "development" | "production") {
    const app = realpathSync(mkdtempSync(join(tmpdir(), "flyck-hot-")));
    cleanup.push(app);
    cpSync(join(import.meta.dirname, "__fixtures__/basic"), app, { recursive: true });
    return flyck({ root: app, platform: "ios", ...(mode === undefined ? {} : { mode }) }).map((plugin) => plugin.name);
  }

  it("is part of the dev server build only", () => {
    expect(pluginNames("development")).toContain("flyck:route-hot");
    expect(pluginNames("production")).not.toContain("flyck:route-hot");
    expect(pluginNames()).not.toContain("flyck:route-hot");
  });
});
