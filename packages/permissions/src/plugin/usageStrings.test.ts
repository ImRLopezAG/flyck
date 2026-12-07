import "./index";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { declaredUsageStrings } from "flyck/cli-kit";

test("the bundler plugin contributes permission usage strings to catalog extraction without loading the CLI", () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-permission-messages-"));
  try {
    writeFileSync(
      join(root, "app.json"),
      JSON.stringify({
        bundler: {
          plugins: [["@flyck/permissions/plugin", { camera: "Scan codes", location: { whenInUse: "Find stores" } }]],
        },
      }),
    );
    expect(declaredUsageStrings(root)).toEqual(["Scan codes", "Find stores"]);
    writeFileSync(join(root, "app.json"), JSON.stringify({ bundler: { plugins: [] } }));
    expect(declaredUsageStrings(root)).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
