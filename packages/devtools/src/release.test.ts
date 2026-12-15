import { join } from "node:path";
import { rolldown } from "rolldown";
import { describe, expect, it } from "vite-plus/test";

const entry = join(import.meta.dirname, "__fixtures__/app.ts");

async function bundle(dev: boolean) {
  const build = await rolldown({
    input: entry,
    platform: "neutral",
    external: (id) => !id.startsWith(".") && !id.startsWith("/"),
    transform: { define: { __DEV__: String(dev) } },
    treeshake: true,
  });
  const { output } = await build.generate({ format: "esm" });
  await build.close();
  return output.map((chunk) => (chunk.type === "chunk" ? chunk.code : "")).join("\n");
}

describe("devtools client in builds", () => {
  it("is present in a development build", async () => {
    const code = await bundle(true);
    expect(code).toContain("__flyck/bus");
    expect(code).toContain("WebSocket");
    expect(code).toContain("createNetwork");
    expect(code).toContain("createDatabaseInspector");
    // perf — begin
    expect(code).toContain("observePerf");
    // perf — end
    // tap-inspection — begin
    expect(code).toContain("ViewInspector");
    // tap-inspection — end
  });

  it("is absent from a release build", async () => {
    const code = await bundle(false);
    expect(code).not.toContain("__flyck");
    expect(code).not.toContain("WebSocket");
    for (const marker of [
      "createNetwork",
      "createDatabaseInspector",
      "parseNetwork",
      "parseDatabase",
      "flyck.db.devtools",
      "sensitiveColumn",
    ])
      expect(code).not.toContain(marker);
    // perf — begin
    for (const marker of ["observePerf", "installFetchProfiler", "sampleRuntimeMetrics", "createPerfBuffer"])
      expect(code).not.toContain(marker);
    // perf — end
    // tap-inspection — begin
    for (const marker of ["ViewInspector", "createTapInspection", "captureTap"]) expect(code).not.toContain(marker);
    // tap-inspection — end
  });
});
