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
    expect(code).toContain("__nitro-router/bus");
    expect(code).toContain("WebSocket");
  });

  it("is absent from a release build", async () => {
    const code = await bundle(false);
    expect(code).not.toContain("__nitro-router");
    expect(code).not.toContain("WebSocket");
    expect(code).not.toContain("snapshot");
  });
});
