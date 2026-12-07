import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";

// Test doubles stand in for native protection and report success without
// doing anything, so a production entry must never hand one out.
const productionEntries = {
  ".": () => import("./index"),
  "./kit": () => import("./kit/index"),
  "./plugin": () => import("./plugin/index"),
  "./extensions": () => import("./extensions/index"),
} as const;

describe("production entries", () => {
  for (const [entry, load] of Object.entries(productionEntries)) {
    test(`${entry} exports no mock`, async () => {
      const exported = Object.keys(await load());
      expect(exported.filter((name) => /^mock/i.test(name))).toEqual([]);
    });
  }

  test("the screen-security mock is reachable from flyck/kit/testing", () => {
    // The testing barrel loads native views, so read its source instead.
    const source = readFileSync(join(import.meta.dirname, "kit/testing.ts"), "utf8");
    expect(source).toMatch(/export \{[^}]*\bmockScreenSecurity\b[^}]*\} from "\.\.\/screen\/mockScreenSecurity"/);
  });
});
