import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import { defaultPlugin } from "./index";

it("flyck add tasks registers the plugin the package exports", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  expect(manifest.exports["./plugin"]).toBeDefined();
  expect(defaultPlugin).toBe("@flyck/tasks/plugin");
});
