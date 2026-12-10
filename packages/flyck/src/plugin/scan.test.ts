import { describe, expect, test } from "vite-plus/test";
import { routeIdOf } from "./scan";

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
