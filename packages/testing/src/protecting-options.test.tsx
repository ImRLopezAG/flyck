import { expect, it, vi } from "vite-plus/test";
// The on-device harness runner and native navigation; only the testing entry's module graph matters.
vi.mock("nitro-ui-harness", () => ({ render: () => {}, waitFor: () => {} }));
vi.mock("virtual:flyck/slots", () => ({ slots: [] }));
vi.mock(
  "nitro-ui-navigation",
  () =>
    new Proxy(
      {},
      { has: (_target, key) => key !== "then", get: (_target, key) => (key === "then" ? undefined : () => {}) },
    ),
);

import { createRootRoute, createRoute } from "flyck";
import { renderRouter } from "./index";

it("rejects protecting options through the testing entry when their owner isn't registered", () => {
  expect(typeof renderRouter).toBe("function");
  const root = createRootRoute();
  expect(() => createRoute({ getParentRoute: () => root, path: "/locked", biometric: true } as never)).toThrow(
    /biometric.*flyck add auth/,
  );
  expect(() => createRoute({ getParentRoute: () => root, path: "/camera", permissions: ["camera"] } as never)).toThrow(
    /permissions.*flyck add permissions/,
  );
  expect(() => createRoute({ getParentRoute: () => root, path: "/premium", flag: "premium" } as never)).toThrow(
    /flag.*flyck add flags/,
  );
});

vi.mock("flyck/kit/testing", async () => {
  const { createContext } = await import("react");
  return { Root: () => null, NativeProbeContext: createContext(null) };
});

it("simulates a deep link without a feature package", async () => {
  const openUrl = vi.fn(async () => true);
  const { simulateDeepLink } = await import("./index");
  expect(await simulateDeepLink({ openUrl } as never, "example://notes/7")).toBe(true);
  expect(openUrl).toHaveBeenCalledExactlyOnceWith("example://notes/7", { source: "deepLink" });
});
