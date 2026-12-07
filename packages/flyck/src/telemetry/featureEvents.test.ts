import "../../test/register";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { TelemetryEvent } from "./events";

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
vi.mock("./native", () => ({ createTelemetryNative: () => undefined }));

const settle = (ms = 15) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("feature events through telemetry", () => {
  beforeEach(async () => {
    vi.resetModules();
    await import("../../test/register");
  });
  afterEach(() => vi.resetModules());

  it("an exposure and a purchase event reach the telemetry adapters with no call from the app", async () => {
    const { telemetry } = await import("./index");
    const { createRouter } = await import("../router/createRouter");
    const { createRootRoute, createRoute } = await import("../router/route");
    const { publishExposure, publishPurchase } = await import("../extensions/featureEvents");
    const sent: TelemetryEvent[] = [];
    const root = createRootRoute({
      telemetry: {
        consent: true,
        adapters: [{ name: "capture", send: (events: TelemetryEvent[]) => void sent.push(...events) }],
      },
    } as never);
    createRouter({
      routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: "/" } as never)]),
      initialHref: "/",
    } as never);
    await settle();
    publishExposure({ experiment: "checkout", variant: "green", adapter: "custom" });
    publishPurchase("purchase_completed", { productId: "coins" });
    await telemetry.flush();
    expect(sent.find((event) => event.name === "experiment_exposure")).toMatchObject({
      type: "event",
      properties: { experiment: "checkout", variant: "green", adapter: "custom" },
    });
    expect(sent.find((event) => event.name === "purchase_completed")).toMatchObject({
      properties: { productId: "coins" },
    });
  });
});
