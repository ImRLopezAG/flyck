import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { compileIgnorePattern } from "./conventions";
import { isScannedRouteFile, scanRoutes } from "./scan";
import { scaffoldSuffixFile } from "./standalone";
import { findForbiddenImport, scanSuffixFiles, standaloneError, suffixFileId, suffixKindOf } from "./suffixFiles";

function routes(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "flyck-suffix-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const REFERENCE_IGNORE = compileIgnorePattern("(^|/)(modules|__tests__)(/|$)")!;

describe("suffix files", () => {
  test("ids are file names without the suffix", () => {
    expect(suffixFileId("app/orders/next-order.widget.tsx")).toBe("next-order");
    expect(suffixFileId("sync.task.ts")).toBe("sync");
    expect(suffixKindOf("a/b.widget.tsx")).toBe("widget");
    expect(suffixKindOf("a/b.task.ts")).toBe("task");
    expect(suffixKindOf("a/new-message.notification.tsx")).toBe("notification");
    expect(suffixFileId("chats/new-message.notification.tsx")).toBe("new-message");
    expect(suffixKindOf("a/b.tsx")).toBeUndefined();
  });

  test("the route scan skips them", () => {
    const root = routes({
      "index.tsx": "",
      "today.widget.tsx": "",
      "orders/index.tsx": "",
      "orders/next-order.widget.tsx": "",
      "orders/sync.task.ts": "",
      "orders/shipped.notification.tsx": "",
    });
    expect(scanRoutes(root, "-").map((route) => route.key)).toEqual(["index", "orders/index"]);
    expect(isScannedRouteFile("orders/shipped.notification.tsx", "-")).toBe(false);
    expect(isScannedRouteFile("orders/next-order.widget.tsx", "-")).toBe(false);
    expect(isScannedRouteFile("orders/index.tsx", "-")).toBe(true);
  });

  test("collects each kind anywhere under the routes folder, skipping ignored folders", () => {
    const root = routes({
      "today.widget.tsx": "",
      "orders/next-order.widget.tsx": "",
      "orders/modules/draft.widget.tsx": "",
      "orders/sync.task.ts": "",
    });
    const isIgnored = (path: string) => REFERENCE_IGNORE.test(path.slice(root.length + 1));
    expect(scanSuffixFiles(root, "widget", "-", isIgnored).map((file) => file.id)).toEqual(["next-order", "today"]);
    expect(scanSuffixFiles(root, "task", "-", isIgnored).map((file) => file.id)).toEqual(["sync"]);
  });

  test("two files with one id fail, naming both", () => {
    const root = routes({ "a/stats.widget.tsx": "", "b/stats.widget.tsx": "" });
    expect(() => scanSuffixFiles(root, "widget")).toThrow(
      'Two widgets have the id "stats": a/stats.widget.tsx and b/stats.widget.tsx',
    );
  });

  test("a name that is not an id fails", () => {
    const root = routes({ "Next_Order.widget.tsx": "" });
    expect(() => scanSuffixFiles(root, "widget")).toThrow("lowercase words joined by hyphens");
  });

  test("an empty file is filled with the template; one with content is kept", async () => {
    const root = routes({ "orders/next-order.widget.tsx": "", "kept.widget.tsx": "export {};\n" });
    const template = (id: string) => `createWidget(${JSON.stringify(id)})\n`;
    expect(await scaffoldSuffixFile(join(root, "orders/next-order.widget.tsx"), template)).toBe(true);
    expect(readFileSync(join(root, "orders/next-order.widget.tsx"), "utf8")).toBe('createWidget("next-order")\n');
    expect(await scaffoldSuffixFile(join(root, "kept.widget.tsx"), template)).toBe(false);
  });
});

describe("findForbiddenImport", () => {
  const graph: Record<string, string[]> = {
    "/app/src/app/today.widget.tsx": ["/app/src/lib/format.ts", "/app/node_modules/@flyck/activity/dist/widget.js"],
    "/app/src/lib/format.ts": [],
    "/app/src/app/orders/next-order.widget.tsx": ["/app/src/app/orders/modules/eta.ts"],
    "/app/src/app/orders/modules/eta.ts": ["/app/src/app/orders/index.tsx"],
    "/app/src/app/orders/index.tsx": [],
    "/app/src/app/bad.widget.tsx": ["/app/node_modules/flyck/dist/index.js"],
  };
  const rules = {
    isAppFile: (id: string) => id.startsWith("/app/src/"),
    isForbiddenFile: (id: string) => id === "/app/src/app/orders/index.tsx",
    packageOf: (id: string) => id.split("/node_modules/")[1]?.split("/dist")[0],
    forbiddenPackages: ["flyck"],
  };
  const imports = (id: string) => graph[id];

  test("helpers and allowed packages pass", () => {
    expect(findForbiddenImport("/app/src/app/today.widget.tsx", imports, rules)).toBeUndefined();
  });

  test("a route file reached through a helper is reported with the chain", () => {
    const chain = findForbiddenImport("/app/src/app/orders/next-order.widget.tsx", imports, rules)!;
    expect(chain).toEqual([
      "/app/src/app/orders/next-order.widget.tsx",
      "/app/src/app/orders/modules/eta.ts",
      "/app/src/app/orders/index.tsx",
    ]);
    expect(standaloneError("widget", chain, "/app")).toContain(
      "src/app/orders/next-order.widget.tsx must stand alone: it reaches src/app/orders/index.tsx",
    );
  });

  test("a forbidden package is reported by name", () => {
    expect(findForbiddenImport("/app/src/app/bad.widget.tsx", imports, rules)?.at(-1)).toBe("flyck");
  });
});
