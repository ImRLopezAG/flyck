import { expect, it, vi } from "vite-plus/test";
// The on-device harness runner and native navigation; only the testing entry's module graph matters.
vi.mock("nitro-ui-harness", () => ({ render: () => {}, waitFor: () => {} }));
vi.mock("virtual:flyck/slots", () => ({ slots: [] }));
// The testing entry registers the built-in features the way the app entry does; that list loads
// native modules, so here it registers nothing and the check sees only what the test registers.
vi.mock("../extensions/in-tree", () => ({}));
vi.mock(
  "nitro-ui-navigation",
  () =>
    new Proxy(
      {},
      { has: (_target, key) => key !== "then", get: (_target, key) => (key === "then" ? undefined : () => {}) },
    ),
);

import { createRootRoute, createRoute } from "../router/route";
import { renderRouter, simulateNotificationTap, type RenderedRouter } from "./index";
import { defineExtension } from "../extensions";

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

it("sends simulated notification actions to the installed package service", async () => {
  const handle = vi.fn(async () => {});
  defineExtension({ name: "@flyck/notifications", services: { notificationAction: handle } });
  const router = {};
  await simulateNotificationTap({ router } as unknown as RenderedRouter, "/messages/7", {
    action: "reply",
    text: "hello",
  });
  expect(handle).toHaveBeenCalledExactlyOnceWith(router, {
    notificationId: "simulated",
    actionId: "reply",
    text: "hello",
    url: "/messages/7",
    data: {},
  });
});
