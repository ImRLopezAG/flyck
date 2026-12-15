import { join } from "node:path";
import { rolldown } from "rolldown";
import { describe, expect, it } from "vite-plus/test";

// The telemetry runtime as an app bundles it, with every package left external.
async function bundle(dev: boolean) {
  const build = await rolldown({
    input: join(import.meta.dirname, "index.ts"),
    platform: "neutral",
    external: (id) => !id.startsWith(".") && !id.startsWith("/"),
    transform: { define: { __DEV__: String(dev) } },
    treeshake: true,
  });
  const { output } = await build.generate({ format: "esm" });
  await build.close();
  return output.map((chunk) => (chunk.type === "chunk" ? chunk.code : "")).join("\n");
}

const MARKERS = [
  "installNativePerfProbe",
  "observeDisplayCallbacks",
  "stopDisplayCallbacks",
  "processMemory",
  "gpuSupport",
  "observeGpu",
  "stopGpu",
  "observeMainThread",
  "stopMainThread",
];

describe("telemetry's native performance probe in builds", () => {
  it("is installed in a development build", async () => {
    const code = await bundle(true);
    for (const marker of MARKERS) expect(code).toContain(marker);
  });

  it("is absent from a release build", async () => {
    const code = await bundle(false);
    for (const marker of MARKERS) expect(code).not.toContain(marker);
    // Telemetry's own native bridge stays.
    expect(code).toContain("firstDraw");
  });
});
