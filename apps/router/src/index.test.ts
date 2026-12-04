import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";

test("package entry loads", async () => {
  await expect(import("./index")).resolves.toBeDefined();
});

test("the package never depends on react-dom or @tanstack/react-router", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const declared = { ...manifest.dependencies, ...manifest.peerDependencies };
  expect(Object.keys(declared)).not.toContain("react-dom");
  expect(Object.keys(declared)).not.toContain("@tanstack/react-router");
});
