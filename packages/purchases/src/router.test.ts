import "../test/register";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRootRoute, createRoute, createRouter } from "flyck";
import { reportAppState } from "flyck/kit";
import { purchasesClient } from "./connect";
import { requireEntitlement } from "./requireEntitlement";
import { observeInstrumentation } from "flyck/kit";
import type { PurchaseTransaction, PurchasesAdapter } from "./types";

const store = vi.hoisted(() => ({
  owned: [] as PurchaseTransaction[],
  changed: () => {},
  unavailable: false,
  calls: 0,
  hang: false,
}));
vi.mock("./native", () => ({
  nativePurchases: (): PurchasesAdapter => ({
    products: async () => [],
    current: async () => {
      store.calls += 1;
      if (store.hang) return new Promise<never>(() => {});
      if (store.unavailable) throw new Error("Play Billing unavailable: 3");
      return store.owned;
    },
    restore: async () => store.owned,
    buy: async (productId) => {
      store.owned = [{ id: "t", productId, receipt: "signed", verified: true }];
      return { status: "purchased", transactions: store.owned };
    },
    finish: async () => {},
    manageSubscriptions: async () => {},
    subscribe: (changed) => {
      store.changed = changed;
      return () => {};
    },
  }),
}));
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 30));
const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  store.owned = [];
  store.unavailable = false;
  store.calls = 0;
  store.hang = false;
});
function setup() {
  const root = createRootRoute({
    purchases: {
      products: { pro_yearly: "subscription", lifetime: "nonConsumable" },
      entitlements: { pro: ["pro_yearly", "lifetime"] },
    },
  });
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const paywall = createRoute({
    getParentRoute: () => root,
    path: "paywall",
    validateSearch: (search: unknown) => search,
  } as never);
  const gated = createRoute({
    getParentRoute: () => root,
    id: "_app",
    middleware: [requireEntitlement("pro", { redirectTo: "/paywall", presentation: "modal" })],
  } as never);
  const target = createRoute({ getParentRoute: () => gated, path: "export" } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, paywall, gated.addChildren([target])]),
    navigationFixes: true,
    initialHref: "/",
  } as never);
  cleanups.push(() => router.disconnect());
  return router;
}
describe("entitlement routing", () => {
  it("sends a protected route to the paywall when the store cannot report ownership", async () => {
    store.unavailable = true;
    const router = setup();
    await settle();
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/paywall");
  });

  it("retries an unavailable store at most once per interval across guarded navigations", async () => {
    store.unavailable = true;
    const router = setup();
    await settle();
    await router.navigate({ to: "/export" } as never);
    await settle();
    const calls = store.calls;
    await router.navigate({ to: "/" } as never);
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/paywall");
    expect(store.calls).toBe(calls);
  });

  it("does not wait for a store retry when a cached grant already opens the route", async () => {
    const router = setup();
    store.owned = [{ id: "t", productId: "pro_yearly", receipt: "signed", verified: true }];
    await purchasesClient().refresh();
    store.unavailable = true;
    await purchasesClient()
      .refresh()
      .catch(() => {});
    store.hang = true;
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
  });

  it("keeps an unexpired grant from the last store answer while the store is unreachable", async () => {
    store.unavailable = true;
    const router = setup();
    await settle();
    // The store recovers and reports ownership: the route opens.
    store.unavailable = false;
    store.owned = [{ id: "t", productId: "pro_yearly", receipt: "signed", verified: true }];
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
    await router.navigate({ to: "/" } as never);
    await settle();
    // The store stops answering: with no definite answer that ownership ended, the grant still opens the route.
    store.owned = [];
    store.unavailable = true;
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
  });

  it("keeps an open protected screen when a refresh fails after a successful start-up", async () => {
    store.owned = [{ id: "t", productId: "pro_yearly", receipt: "signed", verified: true }];
    const router = setup();
    await purchasesClient().ready;
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
    store.unavailable = true;
    await purchasesClient()
      .refresh()
      .catch(() => {});
    await settle();
    expect(purchasesClient().lastError()).toBe("store-unavailable");
    // The open protected screen stays, and a new navigation to it is allowed.
    expect(router.state.location.pathname).toBe("/export");
    await router.navigate({ to: "/" } as never);
    await settle();
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
  });

  it("moves an open protected screen to the paywall as soon as the store answers that ownership ended", async () => {
    store.owned = [{ id: "t", productId: "pro_yearly", receipt: "signed", verified: true }];
    const router = setup();
    await purchasesClient().ready;
    await router.navigate({ to: "/export" } as never);
    await settle();
    store.owned = [{ id: "t", productId: "pro_yearly", receipt: "signed", verified: true, revoked: true }];
    await purchasesClient().refresh();
    await settle();
    expect(router.state.location.pathname).toBe("/paywall");
  });

  it("treats a cached grant past its expiry as not owned while the store is unreachable", async () => {
    store.owned = [
      { id: "t", productId: "pro_yearly", receipt: "signed", verified: true, expiresAt: Date.now() + 150 },
    ];
    const router = setup();
    await purchasesClient().ready;
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
    store.unavailable = true;
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
    await settle();
    expect(router.state.location.pathname).toBe("/paywall");
  });

  it("checks expiry when the guard runs, not only when the expiry timer fires", async () => {
    const now = Date.now();
    store.owned = [{ id: "t", productId: "pro_yearly", receipt: "signed", verified: true, expiresAt: now + 60_000 }];
    const router = setup();
    await purchasesClient().ready;
    store.unavailable = true;
    // The device slept past expiry; the timer has not fired yet.
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 120_000);
    await router.navigate({ to: "/export" } as never);
    await settle();
    clock.mockRestore();
    expect(router.state.location.pathname).toBe("/paywall");
  });

  it("keeps a lifetime purchase while the store is unreachable", async () => {
    store.owned = [{ id: "l", productId: "lifetime", receipt: "signed", verified: true }];
    const router = setup();
    await purchasesClient().ready;
    store.unavailable = true;
    await purchasesClient()
      .refresh()
      .catch(() => {});
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
  });

  it("AE37: replaces the modal paywall with the original route after purchase, and rehydrates ownership on relaunch", async () => {
    const router = setup();
    await settle();
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/paywall");
    const events = vi.fn();
    cleanups.push(
      observeInstrumentation((event) => {
        if (event.type === "purchase") events(event.name, event.properties);
      }),
    );
    await purchasesClient().buy("pro_yearly");
    await settle();
    expect(router.state.location.pathname).toBe("/export");
    const entries = Object.values(router.outlets.snapshot().outlets).flat();
    expect(entries.some((entry) => entry.href.startsWith("/paywall"))).toBe(false);
    expect(events).toHaveBeenCalledWith("purchase", { productId: "pro_yearly", status: "purchased" });
    cleanups.shift()!();
    const relaunched = setup();
    await purchasesClient().ready;
    expect(purchasesClient().getSnapshot().pro).toBe(true);
    await relaunched.navigate({ to: "/export" } as never);
    await settle();
    expect(relaunched.state.location.pathname).toBe("/export");
  });
  it("allows the original target after initial store lookup failed but a purchase recovered", async () => {
    const native = await import("./native");
    const implementation = native.nativePurchases;
    const spy = vi.spyOn(native, "nativePurchases").mockImplementationOnce((options) => {
      const adapter = implementation(options);
      adapter.current = vi
        .fn()
        .mockRejectedValueOnce(new Error("Store temporarily unavailable"))
        .mockImplementation(async () => store.owned);
      return adapter;
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const router = setup();
    await expect(purchasesClient().ready).rejects.toThrow("Store temporarily unavailable");
    await settle();
    await purchasesClient().buy("pro_yearly");
    await router.navigate({ to: "/export" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/export");
    expect(router.state.matches.every((match) => match.status === "success")).toBe(true);
    spy.mockRestore();
    quiet.mockRestore();
  });
  it("rechecks on foreground and removes access after a refund", async () => {
    const router = setup();
    await settle();
    await purchasesClient().buy("pro_yearly");
    await router.navigate({ to: "/export" } as never);
    store.owned = [];
    reportAppState(router.windowId, "background");
    reportAppState(router.windowId, "active");
    await settle();
    expect(purchasesClient().getSnapshot().pro).toBe(false);
    expect(router.state.location.pathname).toBe("/paywall");
  });
});
