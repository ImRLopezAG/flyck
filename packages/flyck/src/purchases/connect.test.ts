import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { connectPurchases, purchasesClient } from "./connect";
import type { PurchaseTransaction, PurchasesAdapter, PurchasesOptions } from "./types";

const store = vi.hoisted(() => ({
  owned: [] as PurchaseTransaction[],
  failure: undefined as Error | undefined,
}));
vi.mock("./native", () => ({
  nativePurchases: (): PurchasesAdapter => ({
    products: async () => [],
    current: async () => {
      if (store.failure) throw store.failure;
      return store.owned;
    },
    restore: async () => store.owned,
    buy: async () => ({ status: "cancelled", transactions: [] }),
    finish: async () => {},
    manageSubscriptions: async () => {},
    subscribe: () => () => {},
  }),
}));

const secret = "Bearer sk_live_super_secret_token";
const coin: PurchaseTransaction = { id: "t", productId: "coins", receipt: "signed", verified: true };
let foreground: (state: string) => void = () => {};
const router = {
  state: { location: { pathname: "/", search: {} } },
  getMatchedRoutes: () => [undefined, undefined, undefined] as const,
  navigate: async () => {},
  invalidate: async () => {},
  subscribeAppState: (listener: (state: string) => void) => {
    foreground = listener;
    return () => {};
  },
};
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));
const spies = () => ({
  info: vi.spyOn(console, "info").mockImplementation(() => {}),
  warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
  error: vi.spyOn(console, "error").mockImplementation(() => {}),
});
let stop = () => {};
function connect(extra: Partial<PurchasesOptions> = {}) {
  stop = connectPurchases(router, {
    products: { coins: "consumable", pro: "subscription" },
    entitlements: { pro: ["pro"] },
    ...extra,
  });
}
beforeEach(() => {
  store.owned = [];
  store.failure = undefined;
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
});
const logged = (console_: ReturnType<typeof spies>) =>
  JSON.stringify([...console_.info.mock.calls, ...console_.warn.mock.calls, ...console_.error.mock.calls]);

describe("purchase error logging", () => {
  it("never logs the rejection object, which can carry tokens or receipts", async () => {
    const output = spies();
    store.owned = [coin];
    const failure = Object.assign(new Error(`delivery failed ${secret}`), { headers: { authorization: secret } });
    connect({
      deliver: async () => {
        throw failure;
      },
    });
    await purchasesClient().ready.catch(() => {});
    foreground("active");
    await settle();
    expect(output.info.mock.calls.length + output.warn.mock.calls.length).toBeGreaterThan(0);
    expect(logged(output)).not.toContain("sk_live");
    expect(output.warn.mock.calls.flat().some((value) => value === failure)).toBe(false);
  });

  it("logs a delivery failure after an offline start has recovered", async () => {
    const output = spies();
    store.failure = new Error("Play Billing unavailable: 3");
    store.owned = [coin];
    connect({
      deliver: async () => {
        throw new Error("delivery offline");
      },
    });
    await purchasesClient().ready.catch(() => {});
    expect(output.info).toHaveBeenCalledTimes(1);
    store.failure = undefined;
    foreground("active");
    await settle();
    expect(output.warn).toHaveBeenCalledTimes(1);
    expect(String(output.warn.mock.calls[0]?.[0])).toContain("delivery");
    expect(purchasesClient().lastError()).toBe("delivery");
  });

  it("logs a verification failure once per refresh", async () => {
    const output = spies();
    store.owned = [coin];
    connect({
      verify: async () => {
        throw new Error("verify down");
      },
    });
    await purchasesClient().ready.catch(() => {});
    await settle();
    expect(output.warn).toHaveBeenCalledTimes(1);
    output.warn.mockClear();
    foreground("active");
    await settle();
    expect(output.warn).toHaveBeenCalledTimes(1);
    expect(String(output.warn.mock.calls[0]?.[0])).toContain("verification");
  });

  it("stays quiet when a store-unavailable error repeats, and clears the last error on success", async () => {
    const output = spies();
    store.failure = new Error("Play Billing unavailable: 3");
    connect();
    await purchasesClient().ready.catch(() => {});
    foreground("active");
    foreground("active");
    await settle();
    expect(output.info).toHaveBeenCalledTimes(1);
    expect(output.warn).not.toHaveBeenCalled();
    expect(purchasesClient().lastError()).toBe("store-unavailable");
    store.failure = undefined;
    foreground("active");
    await settle();
    expect(purchasesClient().lastError()).toBeUndefined();
  });
});
