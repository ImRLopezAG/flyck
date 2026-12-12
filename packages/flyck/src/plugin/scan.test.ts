import { describe, expect, test } from "vite-plus/test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isScannedRouteFile, routeIdOf, scanRoutes } from "./scan";

describe("routeIdOf", () => {
  test("folder routes keep their shape", () => {
    expect(routeIdOf("index")).toBe("/");
    expect(routeIdOf("route")).toBe("/");
    expect(routeIdOf("notes/route")).toBe("/notes");
    expect(routeIdOf("notes/index")).toBe("/notes/");
    expect(routeIdOf("notes/$id")).toBe("/notes/$id");
  });

  test("dot-flat names split on dots, as the TanStack generator does", () => {
    expect(routeIdOf("posts.$id")).toBe("/posts/$id");
    expect(routeIdOf("posts.index")).toBe("/posts/");
    expect(routeIdOf("posts.route")).toBe("/posts");
    expect(routeIdOf("(tabs).feed/route")).toBe("/(tabs)/feed");
  });

  test("escaped dots and segments stay literal", () => {
    expect(routeIdOf("blog[.]rss")).toBe("/blog.rss");
    expect(routeIdOf("docs/[index]")).toBe("/docs/index");
  });
});

describe("stylesheets in the routes folder", () => {
  test("global.css beside the routes is never a route", () => {
    expect(isScannedRouteFile("global.css", "-")).toBe(false);
    expect(isScannedRouteFile("settings/theme.css", "-")).toBe(false);
    const routes = mkdtempSync(join(tmpdir(), "flyck-scan-css-"));
    try {
      mkdirSync(join(routes, "settings"));
      for (const file of ["__root.tsx", "index.tsx", "global.css", "settings/index.tsx", "settings/theme.css"])
        writeFileSync(join(routes, file), "");
      expect(
        scanRoutes(routes, "-")
          .map((route) => route.key)
          .sort(),
      ).toEqual(["__root", "index", "settings/index"]);
    } finally {
      rmSync(routes, { recursive: true, force: true });
    }
  });
});
