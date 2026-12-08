import "../test-register";
import { expect, it, vi } from "vite-plus/test";
import { createRouter } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { registerDatabaseStartup } from "./startup";
vi.stubGlobal("scrollTo", () => {});

it("waits for startup before root beforeLoad and the first child loader", async () => {
  const order: string[] = [];
  registerDatabaseStartup("test", async () => {
    await Promise.resolve();
    order.push("migration");
  });
  const root = createRootRoute({
    beforeLoad: () => {
      order.push("root");
    },
  });
  const index = createRoute({
    getParentRoute: () => root,
    path: "/",
    loader: () => {
      order.push("loader");
      return true;
    },
  });
  const router = createRouter({ routeTree: root.addChildren([index]) });
  await router.load();
  expect(order.indexOf("migration")).toBeLessThan(order.indexOf("root"));
  expect(order.indexOf("root")).toBeLessThan(order.indexOf("loader"));
  router.disconnect();
});

it("routes startup failures to the root and never runs a child loader", async () => {
  let loaded = false;
  registerDatabaseStartup("test", async () => {
    throw new Error("Migration broken failed");
  });
  const root = createRootRoute({});
  const index = createRoute({
    getParentRoute: () => root,
    path: "/",
    loader: () => {
      loaded = true;
    },
  });
  const router = createRouter({ routeTree: root.addChildren([index]) });
  await router.load();
  expect(loaded).toBe(false);
  expect(router.state.matches.find((match) => match.routeId === "__root__")?.status).toBe("error");
  router.disconnect();
});

it("retries startup after a failed attempt instead of caching the rejection", async () => {
  vi.resetModules();
  const { databaseStartup, registerDatabaseStartup: register } = await import("./startup");
  let attempts = 0;
  register("flaky", async () => {
    if (++attempts === 1) throw new Error("migration failed");
  });
  await expect(databaseStartup()).rejects.toThrow("migration failed");
  await expect(databaseStartup()).resolves.toBeUndefined();
  expect(attempts).toBe(2);
});
