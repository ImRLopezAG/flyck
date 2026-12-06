import "../../test/register";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { TelemetryEvent } from "../telemetry/events";
import type { FlagSnapshot } from "./types";

vi.mock("nitro-mmkv", () => ({
  MMKV: class {
    private data = new Map<string, string>();
    getString(key: string) {
      return this.data.get(key);
    }
    set(key: string, value: string) {
      this.data.set(key, value);
    }
    remove(key: string) {
      this.data.delete(key);
    }
  },
}));
vi.mock("../telemetry/native", () => ({ createTelemetryNative: () => undefined }));

const settle = (ms = 15) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("exposure through telemetry", () => {
  beforeEach(async () => {
    vi.resetModules();
    await import("../../test/register");
  });
  afterEach(() => vi.resetModules());

  it("an experiment's exposure reaches the telemetry adapters as one experiment_exposure event, with no call from the app", async () => {
    const { telemetry } = await import("../telemetry/index");
    const { createRouter } = await import("../router/createRouter");
    const { createRootRoute, createRoute } = await import("../router/route");
    const { configureFlagRuntime, resetFlags } = await import("./registry");
    const sent: TelemetryEvent[] = [];
    const { custom } = await import("./adapters");
    const cached: FlagSnapshot = { checkout: "green" };
    configureFlagRuntime({
      storage: () => ({
        getString: (key: string) => (key === "snapshot" ? JSON.stringify(cached) : undefined),
        set: () => {},
      }),
      userId: () => undefined,
    });
    const root = createRootRoute({
      flags: { adapter: custom({ fetch: () => new Promise<FlagSnapshot>(() => {}) }) },
      telemetry: {
        consent: true,
        adapters: [{ name: "capture", send: (events: TelemetryEvent[]) => void sent.push(...events) }],
      },
    } as never);
    const { currentFlags } = await import("./registry");
    createRouter({
      routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: "/" } as never)]),
      initialHref: "/",
    } as never);
    await settle();
    const store = currentFlags()!;
    store.expose("checkout", store.variant("checkout")!);
    store.expose("checkout", "green");
    await telemetry.flush();
    resetFlags();
    const exposures = sent.filter((event) => event.name === "experiment_exposure");
    expect(exposures).toHaveLength(1);
    expect(exposures[0]).toMatchObject({
      type: "event",
      properties: { experiment: "checkout", variant: "green", adapter: "custom" },
    });
  });
});
