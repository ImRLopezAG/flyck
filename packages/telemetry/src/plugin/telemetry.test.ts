import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { declaresTelemetry, noopModule, telemetryPlugin } from "./telemetry";
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
describe("telemetry plugin", () => {
  it("removes telemetry, MMKV and adapter code when root has no telemetry", async () => {
    const root = mkdtempSync(join(tmpdir(), "telemetry-off-"));
    roots.push(root);
    mkdirSync(join(root, "src/routes"), { recursive: true });
    writeFileSync(join(root, "src/routes/__root.tsx"), "export const Route = createRootRoute({ component: App });");
    writeFileSync(join(root, "main.ts"), 'import {telemetry} from "@flyck/telemetry"; telemetry.track("hello");');
    const bundle = await rolldown({ input: join(root, "main.ts"), plugins: [telemetryPlugin(root)] });
    try {
      const result = await bundle.generate({ format: "esm" });
      const code = result.output
        .filter((part) => part.type === "chunk")
        .map((part) => part.code)
        .join("\n");
      expect(code).not.toMatch(/MMKV|TelemetryQueue|adapters|captureError|cold_start/);
      expect(
        result.output.filter((part) => part.type === "chunk").flatMap((part) => Object.keys(part.modules)),
      ).toEqual(expect.arrayContaining(["\0flyck:telemetry-noop"]));
    } finally {
      await bundle.close();
    }
  });
  it("keeps configured and computed options, ignoring comments", () => {
    expect(declaresTelemetry("createRootRoute({ telemetry: { adapters: [] } })")).toBe(true);
    expect(declaresTelemetry("createRootRoute({ ...options })")).toBe(true);
    expect(declaresTelemetry("createRootRoute(options)")).toBe(true);
    expect(declaresTelemetry("// telemetry is disabled\ncreateRootRoute({ component: App })")).toBe(false);
  });
});

it("supports the standalone bundler.plugins factory context", async () => {
  const { default: factory } = await import("./telemetry");
  const root = mkdtempSync(join(tmpdir(), "telemetry-factory-"));
  roots.push(root);
  mkdirSync(join(root, "app/screens"), { recursive: true });
  writeFileSync(
    join(root, "app.json"),
    JSON.stringify({ bundler: { plugins: [["flyck/plugin", { srcDirectory: "app", routesDirectory: "screens" }]] } }),
  );
  writeFileSync(join(root, "app/screens/__root.tsx"), "createRootRoute({component: App})");
  writeFileSync(join(root, "main.ts"), 'import {telemetry} from "@flyck/telemetry"; telemetry.track("test")');
  const plugin = factory({ root }, {});
  const bundle = await rolldown({ input: join(root, "main.ts"), plugins: plugin });
  try {
    const result = await bundle.generate({ format: "esm" });
    expect(
      result.output.filter((part) => part.type === "chunk").flatMap((part) => Object.keys(part.modules)),
    ).toContain("\0flyck:telemetry-noop");
  } finally {
    await bundle.close();
  }
});

describe("telemetry no-op module", () => {
  it("exposes every key of the real exports", async () => {
    const noop = (await import(`data:text/javascript,${encodeURIComponent(noopModule)}`)) as {
      telemetry: object;
      createTelemetry: () => object;
    };
    await import("../../test/register");
    const real = await import("../index");
    const client = real.createTelemetry({ adapters: [] }, { getString: () => undefined, set: () => {} });
    expect(Object.keys(noop.telemetry).sort()).toEqual(Object.keys(real.telemetry).sort());
    expect(Object.keys(noop.createTelemetry()).sort()).toEqual(Object.keys(client).sort());
  });
});
