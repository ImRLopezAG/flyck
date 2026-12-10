import { describe, expect, it } from "vite-plus/test";
import { checkForUpdate, currentUpdate, toManifest } from "./index";

describe("toManifest", () => {
  it("parses metadata and extra", () => {
    const manifest = toManifest({
      id: "a",
      runtimeVersion: "1",
      createdAt: "t",
      launchAssetHash: "h",
      launchAssetUrl: "u",
      metadataJson: '{"extra":{"flyck":{"platform":"ios"}}}',
    });
    expect(manifest.extra).toEqual({ flyck: { platform: "ios" } });
    expect(manifest.metadata).toBeUndefined();
  });
});

describe("without the native module", () => {
  it("reports the embedded bundle and fails checks clearly", async () => {
    expect(currentUpdate().isEmbedded).toBe(true);
    await expect(checkForUpdate({ url: "https://x" })).rejects.toThrow(/native module is missing/);
  });
});
