import { expect, test } from "vite-plus/test";
import { safeRedirect } from "./safeRedirect";

/** A route tree with a catch-all route: every path matches. */
const everyPath = { getMatchedRoutes: (pathname: string) => [undefined, {}, { id: pathname }] as const };

test("dot segments and stripped tabs never turn a redirect into another host", () => {
  for (const value of ["/.//evil.com", "/a/..//evil.com", "/%2e//evil.com", "/\t\\evil.com", "/./\\evil.com"]) {
    expect(safeRedirect(everyPath, value)).toBe("/");
  }
  expect(safeRedirect(everyPath, "/a/../settings?x=1#top")).toBe("/settings?x=1#top");
});

test("a target without a leading slash is not resolved: it falls back to /", () => {
  for (const value of ["settings", "./settings", "?tab=1", "#top", ""]) {
    expect(safeRedirect(everyPath, value)).toBe("/");
  }
});
