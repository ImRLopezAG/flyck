// links — begin
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { doctorLinking, planLinking } from "./linking";
import {
  exportLinks,
  openCommands,
  parseFlags,
  parseTestArgs,
  parseRouteTree,
  pathPatterns,
  readLinking,
  testLink,
  testUrl,
  type CommandResult,
  type RunCommand,
} from "./links";
import { applySplash } from "../cli-kit/apply";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (path: string) => readFileSync(join(root, path), "utf8");
const MANIFEST = "android/app/src/main/AndroidManifest.xml";

interface Route {
  id: string;
  path: string;
  fullPath: string;
  module: string;
  parent?: string;
  linking?: string;
}

/** A route table and files in the shape TanStack's generator writes, so the CLI reads what it will find. */
function routeTree(routes: Route[]) {
  const name = (route: Route) => `${route.module.replace(/\W+/g, "_")}RouteImport`;
  const imports = [
    `import { Route as rootRouteImport } from './routes/__root'`,
    ...routes.map((route) => `import { Route as ${name(route)} } from './routes/${route.module}'`),
  ];
  const entries = routes.map((route) =>
    [
      `    '${route.fullPath}': {`,
      `      id: '${route.id}'`,
      `      path: '${route.path}'`,
      `      fullPath: '${route.fullPath}'`,
      `      preLoaderRoute: typeof ${name(route)}`,
      `      parentRoute: typeof ${route.parent === undefined ? "rootRouteImport" : name(routes.find((other) => other.id === route.parent)!)}`,
      `    }`,
    ].join("\n"),
  );
  write(
    "src/routeTree.gen.ts",
    `${imports.join("\n")}\n\ndeclare module '@tanstack/react-router' {\n  interface FileRoutesByPath {\n${entries.join("\n")}\n  }\n}\n`,
  );
  write("src/routes/__root.tsx", "export const Route = createRootRoute({})\n");
  for (const route of routes) {
    const option = route.linking === undefined ? "" : `  linking: ${route.linking},\n`;
    write(`src/routes/${route.module}.tsx`, `export const Route = createFileRoute('${route.id}')({\n${option}})\n`);
  }
}

/** `/notes/$id` opts in; `/settings/billing` is excluded; `/settings` and `/` set nothing. */
const ROUTES: Route[] = [
  { id: "/", path: "/", fullPath: "/", module: "index" },
  { id: "/settings", path: "/settings", fullPath: "/settings", module: "settings" },
  {
    id: "/settings/billing",
    path: "/settings/billing",
    fullPath: "/settings/billing",
    module: "settings/billing",
    linking: "false",
  },
  { id: "/notes/$id", path: "/notes/$id", fullPath: "/notes/$id", module: "notes/$id", linking: "{ universal: true }" },
];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-links-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck links export", () => {
  test("includes only the opted-in routes and excludes a linking: false route", () => {
    routeTree(ROUTES);
    const { written, notes } = exportLinks(root, {
      teamId: "ABCDE12345",
      bundleId: "com.example.fixture",
      packageName: "com.example.fixture",
      sha256: [Array.from({ length: 32 }, () => "AB").join(":")],
    });
    expect(written.map((path) => path.slice(root.length + 1))).toEqual([
      ".well-known/apple-app-site-association",
      ".well-known/assetlinks.json",
    ]);
    expect(JSON.parse(read(".well-known/apple-app-site-association"))).toEqual({
      applinks: {
        details: [
          {
            appIDs: ["ABCDE12345.com.example.fixture"],
            components: [{ "/": "/settings/billing", exclude: true }, { "/": "/notes/*" }],
          },
        ],
      },
    });
    const links = JSON.parse(read(".well-known/assetlinks.json"));
    expect(links[0].target).toMatchObject({ namespace: "android_app", package_name: "com.example.fixture" });
    expect(notes).toEqual([]);
  });

  test("lets a layout's setting cover its children and a child override it", () => {
    routeTree([
      { id: "/shop", path: "/shop", fullPath: "/shop", module: "shop", linking: "{ universal: true }" },
      { id: "/shop/", path: "/", fullPath: "/shop/", module: "shop/index", parent: "/shop" },
      {
        id: "/shop/cart",
        path: "/cart",
        fullPath: "/shop/cart",
        module: "shop/cart",
        parent: "/shop",
        linking: "false",
      },
      { id: "/_pathless", path: "", fullPath: "/", module: "_pathless", linking: "{ universal: true }" },
    ]);
    exportLinks(root, { teamId: "ABCDE12345", bundleId: "a.b", packageName: "a.b", sha256: [] });
    const [detail] = JSON.parse(read(".well-known/apple-app-site-association")).applinks.details;
    // `/shop` and its index share one entry, the pathless layout has no path of its own.
    expect(detail.components).toEqual([{ "/": "/shop/cart", exclude: true }, { "/": "/shop" }]);
  });

  test("reports what it could not find instead of inventing it", () => {
    routeTree(ROUTES);
    const { notes } = exportLinks(root, { sha256: [] });
    expect(notes.join("\n")).toContain("--team-id");
    expect(notes.join("\n")).toContain("--sha256");
  });

  test("refuses flags that would end up in the hosting files malformed", () => {
    routeTree(ROUTES);
    expect(() => exportLinks(root, { teamId: "short", sha256: [] })).toThrow("--team-id");
    expect(() => exportLinks(root, { sha256: ["not-a-fingerprint"] })).toThrow("--sha256");
  });

  test("needs a linking domain and a generated tree", () => {
    expect(() => exportLinks(root, { sha256: [] })).toThrow("generated route tree");
    write(
      "app.json",
      JSON.stringify({ bundler: { plugins: [["flyck/plugin", { linking: { schemes: ["myapp"] } }]] } }),
    );
    expect(() => exportLinks(root, { sha256: [] })).toThrow('no "domains"');
  });
});

describe("route files and paths", () => {
  test("readLinking accepts only literal values", () => {
    const route = (options: string) => `createFileRoute("/a")(${options})`;
    expect(readLinking("a.tsx", route("{ linking: false }"))).toBe(false);
    expect(readLinking("a.tsx", route("{ linking: { universal: true } }"))).toEqual({ universal: true });
    expect(readLinking("a.tsx", route("{ other: 1 }"))).toBeUndefined();
    expect(() => readLinking("a.tsx", route("{ linking: enabled }"))).toThrow("literal");
    expect(() => readLinking("a.tsx", route("{ linking: { universal: false } }"))).toThrow("literal");
    // Only the route's options count, not a `linking` elsewhere in the file.
    expect(readLinking("a.tsx", `const { linking } = config;\n${route("{ linking: false }")}`)).toBe(false);
    expect(readLinking("a.tsx", `const view = { linking: enabled };\n${route("{}")}`)).toBeUndefined();
  });

  test("pathPatterns turns params into wildcards and expands optional segments", () => {
    expect(pathPatterns("/notes/$id")).toEqual(["/notes/*"]);
    expect(pathPatterns("/files/$")).toEqual(["/files/*"]);
    expect(pathPatterns("/")).toEqual(["/"]);
    expect(pathPatterns("/docs/{-$lang}/intro")).toEqual(["/docs/intro", "/docs/*/intro"]);
  });

  test("parseRouteTree reads the real generator's output", () => {
    const real = readFileSync(
      join(import.meta.dirname, "../../../../packages/examples/chat-bench/src/routeTree.gen.ts"),
      "utf8",
    );
    const { routes, rootModule } = parseRouteTree(real);
    expect(rootModule).toBe("./routes/__root");
    expect(routes.find((route) => route.id === "/contact/$chatId")).toMatchObject({
      fullPath: "/contact/$chatId",
      module: "./routes/contact.$chatId",
      parent: "__root__",
    });
  });
});

describe("flyck setup: App Link paths", () => {
  const linking = () => parseOptions(readPluginEntry(root)).linking ?? {};
  const setup = () => applySplash(root, planLinking(root, linking()).outputs);

  test("restricts the autoVerify filter to the opted-in routes, idempotently", () => {
    routeTree(ROUTES);
    setup();
    const first = read(MANIFEST);
    expect(first).toContain('<intent-filter android:autoVerify="true">');
    expect(first).toContain('<data android:host="example.com" />');
    expect(first).toContain('<data android:pathPattern="/notes/.*" />');
    expect(first).not.toContain("/settings");
    setup();
    expect(read(MANIFEST)).toBe(first);
    expect(doctorLinking(root, linking())).toEqual([]);
  });

  test("claims no web path when no route opted in, and every path without a route tree", () => {
    routeTree(ROUTES.filter((route) => route.linking !== "{ universal: true }"));
    setup();
    expect(read(MANIFEST)).not.toContain("autoVerify");
    expect(read(MANIFEST)).toContain('android:scheme="myapp"');
    rmSync(join(root, "src/routeTree.gen.ts"));
    setup();
    expect(read(MANIFEST)).toContain('<intent-filter android:autoVerify="true">');
    expect(read(MANIFEST)).not.toContain("android:path");
  });

  test("doctor reports a manifest that no longer matches the route tree", () => {
    routeTree(ROUTES);
    setup();
    routeTree([
      ...ROUTES,
      {
        id: "/tags/$tag",
        path: "/tags/$tag",
        fullPath: "/tags/$tag",
        module: "tags/$tag",
        linking: "{ universal: true }",
      },
    ]);
    expect(doctorLinking(root, linking()).join("\n")).toContain("intent filters");
  });
});

describe("flyck links test", () => {
  const ok: CommandResult = { status: 0, output: "" };

  test("builds the link from the scheme, or the domain with --web, or takes a full URL", () => {
    expect(testUrl(root, "/notes/42", false)).toBe("myapp://notes/42");
    expect(testUrl(root, "notes/42", true)).toBe("https://example.com/notes/42");
    expect(testUrl(root, "otherapp://x", false)).toBe("otherapp://x");
  });

  test("opens the link on the simulator and the emulator with the app's package", () => {
    const calls: string[][] = [];
    const { lines, code } = testLink(root, "/notes/42", { web: false }, (command, args) => {
      calls.push([command, ...args]);
      return ok;
    });
    expect(calls.find((call) => call.includes("openurl"))).toEqual([
      "xcrun",
      "simctl",
      "openurl",
      "booted",
      "myapp://notes/42",
    ]);
    expect(calls.find((call) => call[0] === "adb")).toEqual([
      "adb",
      "-e",
      "shell",
      "am",
      "start",
      "-W",
      "-a",
      "android.intent.action.VIEW",
      "-c",
      "android.intent.category.BROWSABLE",
      "-d",
      "'myapp://notes/42'",
      "com.example.fixture",
    ]);
    expect(lines).toEqual(["ios: opened myapp://notes/42", "android: opened myapp://notes/42"]);
    expect(code).toBe(0);
  });

  test("refuses to guess the simulator when several are booted", () => {
    const calls: string[][] = [];
    const booted = JSON.stringify({
      devices: {
        "com.apple.CoreSimulator.SimRuntime.iOS-27-0": [
          { udid: "AAA", name: "iPhone A", state: "Booted" },
          { udid: "BBB", name: "iPhone B", state: "Booted" },
        ],
      },
    });
    const result = testLink(root, "/a", { web: false, platform: "ios" }, (command, args) => {
      calls.push([command, ...args]);
      return args.includes("list") ? { status: 0, output: booted } : ok;
    });
    expect(result.code).toBe(1);
    expect(result.lines[0]).toContain("2 simulators are booted");
    expect(result.lines[0]).toContain("AAA");
    expect(result.lines[0]).toContain("--device");
    expect(calls.some((call) => call.includes("openurl"))).toBe(false);
  });

  test("--device opens the link on that simulator or emulator", () => {
    const calls: string[][] = [];
    const record: RunCommand = (command, args) => {
      calls.push([command, ...args]);
      return ok;
    };
    testLink(root, "/a", { web: false, platform: "ios", device: "AAA" }, record);
    testLink(root, "/a", { web: false, platform: "android", device: "emulator-5556" }, record);
    expect(calls[0]).toEqual(["xcrun", "simctl", "openurl", "AAA", "myapp://a"]);
    expect(calls[1]!.slice(0, 3)).toEqual(["adb", "-s", "emulator-5556"]);
  });

  test("quotes the URL for the device's shell", () => {
    const [, args] = openCommands("myapp://a?x=1&y=$(reboot);'", undefined).android;
    expect(args.at(-1)).toBe(`'myapp://a?x=1&y=$(reboot);'\\'''`);
  });

  test("a missing device is a failure only when it was asked for or nothing opened", () => {
    const missing = (command: string): CommandResult =>
      command === "xcrun" ? { status: 1, output: "No devices are booted." } : ok;
    expect(testLink(root, "/a", { web: false }, missing).code).toBe(0);
    expect(testLink(root, "/a", { web: false, platform: "ios" }, missing)).toMatchObject({
      code: 1,
      lines: ["ios: could not open myapp://a: No devices are booted."],
    });
    const none = () => ({ status: 1, output: "x" });
    expect(testLink(root, "/a", { web: false }, none).code).toBe(1);
  });

  test("treats an activity manager error as a failure although adb exits 0", () => {
    const result = testLink(root, "/a", { web: false, platform: "android" }, () => ({
      status: 0,
      output: "Error: Activity not started, unable to resolve Intent",
    }));
    expect(result.code).toBe(1);
  });

  test("parseFlags takes repeatable and comma-separated --sha256", () => {
    expect(parseFlags(["--sha256", "A,B", "--out", "x", "--sha256", "C", "extra"])).toEqual({
      flags: { out: "x", sha256: ["A", "B", "C"] },
      rest: ["extra"],
    });
    expect(() => parseFlags(["--out"])).toThrow("needs a value");
  });
});
// links — end

describe("links test arguments", () => {
  test("take the path with or without a platform", () => {
    expect(parseTestArgs(["/notes/42"])).toEqual({ target: "/notes/42", web: false, platform: undefined });
    expect(parseTestArgs(["--platform", "android", "/notes/42"])).toEqual({
      target: "/notes/42",
      web: false,
      platform: "android",
    });
    expect(parseTestArgs(["/notes/42", "--web", "--platform", "ios"])).toEqual({
      target: "/notes/42",
      web: true,
      platform: "ios",
    });
    expect(() => parseTestArgs(["/notes/42", "--platform", "web"])).toThrow("--platform must be ios or android.");
    expect(() => parseTestArgs([])).toThrow("links test takes one path or URL.");
    expect(parseTestArgs(["/a", "--platform", "ios", "--device", "AAA"])).toEqual({
      target: "/a",
      web: false,
      platform: "ios",
      device: "AAA",
    });
    expect(() => parseTestArgs(["/a", "--device", "AAA"])).toThrow("--device needs --platform");
  });
});
