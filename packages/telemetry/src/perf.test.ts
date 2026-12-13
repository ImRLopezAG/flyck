import { afterEach, expect, it, vi } from "vite-plus/test";
import type { PerfSample } from "flyck/kit";

// Capture the hooks index.ts installs, so the test can drive startup and connect a router itself.
const hooks = vi.hoisted(() => ({
  startup: undefined as ((mark: "bundleLoad" | "splash" | "firstDraw") => void) | undefined,
  instrumentation: undefined as ((router: unknown, slot: string | undefined) => unknown) | undefined,
}));
vi.mock("flyck/kit", async (original) => ({
  ...(await original<typeof import("flyck/kit")>()),
  installStartupObserver: (observer: typeof hooks.startup) => {
    hooks.startup = observer;
  },
  installInstrumentation: (factory: typeof hooks.instrumentation) => {
    hooks.instrumentation = factory;
  },
}));
vi.mock("./connect", () => ({ connectTelemetry: () => ({ dispose() {} }) }));
vi.mock("nitro-mmkv", () => ({
  MMKV: class {
    private values = new Map<string, string>();
    getString(key: string) {
      return this.values.get(key);
    }
    set(key: string, value: string) {
      this.values.set(key, value);
    }
  },
}));

import { NitroModules } from "nitro-core";
import { observePerf, resetPerf } from "flyck/kit";
import { telemetry } from "./index";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetPerf();
});

it("reports missing process start as unavailable, then the native cold start to the dev stream only", async () => {
  vi.stubGlobal("__DEV__", true);
  const samples: PerfSample[] = [];
  const stop = observePerf((sample) => samples.push(sample));

  // No native module connected yet: nothing to measure process start with.
  hooks.startup!("firstDraw");
  expect(samples).toMatchObject([
    { kind: "unavailable", source: "native", metric: "processStart", reason: "noNativeProbe" },
  ]);

  const hybrid = {
    setConsent: vi.fn(),
    observeConnectivity: vi.fn(),
    firstDraw: (callback: (firstDraw: number, processStart: number) => void) => callback(1500, 600),
  };
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(
    class {
      constructor() {
        return hybrid;
      }
    } as never,
  );
  const sent: { type: string; name: string; properties?: Record<string, unknown> }[] = [];
  hooks.instrumentation!(
    {
      routeTree: {
        options: {
          telemetry: {
            adapters: [{ name: "test", send: (events: never[]) => void sent.push(...events) }],
            consent: true,
          },
        },
      },
    },
    undefined,
  );
  hooks.startup!("firstDraw");
  await telemetry.flush();
  stop();

  expect(samples.at(-1)).toMatchObject({
    kind: "startup",
    source: "native",
    mark: "processToFirstDraw",
    durationMs: 900,
  });
  // The vendor stream gets its consented cold start record, and nothing from the profiler.
  expect(sent.map((event) => event.type)).toEqual(["cold_start"]);
  expect(JSON.stringify(sent)).not.toContain("processToFirstDraw");
  expect(JSON.stringify(sent)).not.toContain("noNativeProbe");
});

it("records nothing for the dev stream in release builds", () => {
  vi.stubGlobal("__DEV__", false);
  const samples: PerfSample[] = [];
  const stop = observePerf((sample) => samples.push(sample));
  hooks.startup!("firstDraw");
  stop();
  expect(samples).toEqual([]);
});
