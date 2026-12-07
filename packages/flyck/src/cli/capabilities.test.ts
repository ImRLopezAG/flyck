import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vite-plus/test";
import type { CapabilityDefinition } from "../capabilities/define";
import { capabilityTable } from "../capabilities/table";
import { doctorCapabilities, installedNitroUiVersions } from "./capabilities";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function app(version: string) {
  const root = mkdtempSync(join(tmpdir(), "flyck-capabilities-"));
  roots.push(root);
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { "nitro-ui-navigation": version } }));
  for (const name of ["nitro-ui-navigation", "nitro-ui-renderer"]) {
    mkdirSync(join(root, "node_modules", name), { recursive: true });
    writeFileSync(join(root, "node_modules", name, "package.json"), JSON.stringify({ name, version }));
  }
  return root;
}

it("reads the installed Nitro UI versions", () => {
  expect(installedNitroUiVersions(app("0.4.0"))).toEqual({
    "nitro-ui-navigation": "0.4.0",
    "nitro-ui-renderer": "0.4.0",
  });
});

it("lists every feature stock Nitro UI lacks, with the release it needs and its upstream PR", () => {
  const warnings = doctorCapabilities(app("0.4.0"));
  expect(warnings).toHaveLength(capabilityTable.length);
  const search = warnings.find((line) => line.startsWith("headerSearch "))!;
  expect(search).toContain("nitro-ui-navigation");
  expect(search).toContain("https://github.com/margelo/nitro-ui/pull/1254");
  expect(warnings.find((line) => line.startsWith("fullScreen "))).toContain("no upstream PR yet");
});

it("lists nothing when the installed Nitro UI supports every feature", () => {
  const table: CapabilityDefinition[] = [
    { id: "released", package: "nitro-ui-navigation", summary: "", minVersion: "0.5.0" },
    { id: "patched", package: "nitro-ui-navigation", summary: "", probe: () => true },
  ];
  expect(doctorCapabilities(app("0.5.0"), table)).toEqual([]);
});
