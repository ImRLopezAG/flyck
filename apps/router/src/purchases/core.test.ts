import { describe, expect, it, vi } from "vite-plus/test";
import { createPurchases } from "./core";
import type { PurchasesAdapter, PurchaseTransaction } from "./types";

const transaction: PurchaseTransaction = { id: "t1", productId: "pro_yearly", receipt: "signed", verified: true };
const config = {
  products: { pro_yearly: "subscription", lifetime: "nonConsumable", coins: "consumable" },
  entitlements: { pro: ["pro_yearly", "lifetime"] },
} as const;
function store() {
  let owned: PurchaseTransaction[] = [];
  let changed = () => {};
  const adapter: PurchasesAdapter = {
    products: async () => [],
    buy: async (id) => {
      owned = [{ ...transaction, productId: id }];
      return { status: "purchased", transactions: owned };
    },
    current: async () => owned,
    restore: async () => owned,
    finish: vi.fn(async () => {}),
    manageSubscriptions: async () => {},
    subscribe: (listener) => {
      changed = listener;
      return () => {};
    },
  };
  return {
    adapter,
    set: (value: PurchaseTransaction[]) => {
      owned = value;
      changed();
    },
  };
}
describe("purchases", () => {
  it.each(["ownership", "verification"])("drops expired access when %s refresh fails", async (failure) => {
    vi.useFakeTimers();
    const native = store();
    native.set([{ ...transaction, expiresAt: Date.now() + 1000 }]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    try {
      await client.ready;
      expect(client.getSnapshot().pro).toBe(true);
      if (failure === "ownership")
        native.adapter.current = async () => {
          throw new Error("offline");
        };
      else verify.mockRejectedValue(new Error("offline"));
      await vi.advanceTimersByTimeAsync(1001);
      expect(client.getSnapshot().pro).toBe(false);
      native.adapter.current = async () => [{ ...transaction, expiresAt: Date.now() + 1000 }];
      verify.mockResolvedValue(true);
      await client.refresh();
      expect(client.getSnapshot().pro).toBe(true);
    } finally {
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("keeps unfinished consumables available until an explicit buy delivers them", async () => {
    const native = store();
    native.set([{ ...transaction, productId: "coins" }]);
    const client = createPurchases(config, native.adapter);
    await client.ready;
    await client.restore();
    expect(native.adapter.finish).not.toHaveBeenCalled();
    expect(await client.buy("coins")).toBe("purchased");
    expect(native.adapter.finish).toHaveBeenCalledWith("t1");
    client.dispose();
  });
  it("expires access while running and does not grant revoked or consumable ownership", async () => {
    vi.useFakeTimers();
    const native = store();
    native.set([{ ...transaction, expiresAt: Date.now() + 1000 }]);
    const client = createPurchases(config, native.adapter);
    await client.ready;
    expect(client.getSnapshot().pro).toBe(true);
    await vi.advanceTimersByTimeAsync(1001);
    expect(client.getSnapshot().pro).toBe(false);
    native.set([{ ...transaction, revoked: true }]);
    await client.refresh();
    expect(client.getSnapshot().pro).toBe(false);
    client.dispose();
    const consumable = createPurchases({ ...config, entitlements: { pro: ["coins"] } }, native.adapter);
    native.set([{ ...transaction, productId: "coins" }]);
    await consumable.refresh();
    expect(consumable.getSnapshot().pro).toBe(false);
    consumable.dispose();
    vi.useRealTimers();
  });
  it("grants verified products, records telemetry without receipts, and removes revoked ownership on refresh", async () => {
    const native = store();
    const track = vi.fn();
    const client = createPurchases(config, native.adapter, track);
    await client.ready;
    expect(client.getSnapshot().pro).toBe(false);
    expect(await client.buy("pro_yearly")).toBe("purchased");
    expect(client.getSnapshot().pro).toBe(true);
    expect(track).toHaveBeenCalledWith("purchase", { productId: "pro_yearly", status: "purchased" });
    native.set([]);
    await client.refresh();
    expect(client.getSnapshot().pro).toBe(false);
  });
  it("does not grant or finish an unverified purchase", async () => {
    const native = store();
    native.adapter.buy = async () => ({ status: "purchased", transactions: [{ ...transaction, verified: false }] });
    const client = createPurchases(config, native.adapter);
    await client.ready;
    await expect(client.buy("pro_yearly")).rejects.toThrow("verification");
    expect(client.getSnapshot().pro).toBe(false);
    expect(native.adapter.finish).not.toHaveBeenCalled();
  });
  it("uses backend verification instead of the device verdict and restores after a fresh client", async () => {
    const native = store();
    native.set([{ ...transaction, productId: "lifetime", verified: false }]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    await client.ready;
    await client.restore();
    expect(client.getSnapshot().pro).toBe(true);
    expect(verify).toHaveBeenCalledWith(expect.objectContaining({ receipt: "signed" }));
  });
  it("keeps pending and cancelled purchases locked and never grants consumables as permanent entitlements", async () => {
    const native = store();
    const client = createPurchases(config, native.adapter);
    await client.ready;
    for (const status of ["pending", "cancelled"] as const) {
      native.adapter.buy = async () => ({ status, transactions: [] });
      expect(await client.buy("pro_yearly")).toBe(status);
      expect(client.getSnapshot().pro).toBe(false);
    }
  });
});
