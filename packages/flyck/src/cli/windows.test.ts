import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { parsePlist } from "../cli-kit/plist";
import { planWindows } from "./windows";

test("multi-window setup works without activity installed and preserves the app's scene configuration", () => {
  const root = join(import.meta.dirname, "__fixtures__/template");
  expect(planWindows(root, undefined)).toEqual([]);
  const output = planWindows(root, true)[0]!;
  const before = parsePlist(readFileSync(output.path, "utf8")) as Record<string, unknown>;
  const after = parsePlist(output.text) as Record<string, unknown>;
  expect(after.UIApplicationSceneManifest).toEqual({
    ...(before.UIApplicationSceneManifest as object),
    UIApplicationSupportsMultipleScenes: true,
  });
});
