import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vite-plus/test";
import { mergeStringsFile, withKnownRegions } from "./usage-strings";

const project = readFileSync(
  fileURLToPath(
    new URL("../../../../packages/examples/sync-lab/ios/NitroUI.xcodeproj/project.pbxproj", import.meta.url),
  ),
  "utf8",
);

describe("usage strings", () => {
  test("adds the locales to the Xcode project's regions once, and reports the synchronized app folder", () => {
    const [once, synchronized] = withKnownRegions(project, ["es", "pt-BR"], "NitroUI");
    expect(synchronized).toBe(true);
    expect(once).toMatch(/knownRegions = \(\n\s*en,\n\s*Base,\n\s*es,\n\s*"pt-BR",\n\s*\);/);
    expect(withKnownRegions(once, ["es", "pt-BR"], "NitroUI")[0]).toBe(once);
    expect(withKnownRegions(project, ["es"], "Other")[1]).toBe(false);
  });

  test("merges only the given keys and keeps a file that needs no change byte for byte", () => {
    const file = '/* mine */\n"CFBundleDisplayName" = "Notas";\n"NSCameraUsageDescription" = "Old";\n';
    const merged = mergeStringsFile(file, { NSCameraUsageDescription: 'Say "hi"' }, ["NSContactsUsageDescription"]);
    expect(merged).toBe('/* mine */\n"CFBundleDisplayName" = "Notas";\n"NSCameraUsageDescription" = "Say \\"hi\\"";\n');
    expect(mergeStringsFile(merged, { NSCameraUsageDescription: 'Say "hi"' }, [])).toBe(merged);
  });
});
