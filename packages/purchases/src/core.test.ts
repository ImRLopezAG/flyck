import { describe, expect, it, vi } from "vite-plus/test";
import { createPurchases } from "./core";
import type { PurchasesAdapter, PurchaseTransaction } from "./types";

const transaction: PurchaseTransaction = { id: "t1", productId: "pro_yearly", receipt: "signed", verified: true };
const config = {
  products: { pro_yearly: "subscription", lifetime: "nonConsumable", coins: "consumable" },
  entitlements: { pro: ["pro_yearly", "lifetime"] },
} as const;
function pendingVerdict() {
  let resolve!: (verified: boolean) => void;
  const promise = new Promise<boolean>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}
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
  it.each(["resigned revocation", "stale revocation", "expired subscription", "still owned"])(
    "respects store ownership during a verification outage: %s",
    async (scenario) => {
      vi.useFakeTimers();
      const native = store();
      const owned = { ...transaction, productId: scenario === "expired subscription" ? "pro_yearly" : "lifetime" };
      native.set([owned]);
      const verify = vi.fn(async () => true);
      const client = createPurchases({ ...config, verify }, native.adapter);
      try {
        await client.ready;
        expect(client.entitled("pro")).toBe(true);
        verify.mockRejectedValue(new Error("backend offline"));
        if (scenario !== "resigned revocation") vi.setSystemTime(Date.now() + 60 * 60 * 1000 + 1);
        native.adapter.current = async () => [
          scenario === "resigned revocation"
            ? { ...owned, revoked: true, receipt: "resigned" }
            : scenario === "stale revocation"
              ? { ...owned, revoked: true }
              : scenario === "expired subscription"
                ? { ...owned, productId: "pro_yearly", expiresAt: Date.now() - 1 }
                : owned,
        ];
        await expect(client.refresh()).rejects.toThrow("backend offline");
        expect(client.entitled("pro")).toBe(scenario === "still owned");
      } finally {
        client.dispose();
        vi.useRealTimers();
      }
    },
  );
  it("drops the previous grant when the replacement receipt expires during failed verification", async () => {
    vi.useFakeTimers();
    const native = store();
    native.set([transaction]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    try {
      await client.ready;
      expect(client.entitled("pro")).toBe(true);
      const expiresAt = Date.now() + 1000;
      native.adapter.current = async () => [{ ...transaction, receipt: "replacement", expiresAt }];
      let rejectVerification!: (error: Error) => void;
      verify.mockImplementationOnce(() => new Promise((_, reject) => (rejectVerification = reject)));
      const refresh = expect(client.refresh()).rejects.toThrow("backend offline");
      await vi.advanceTimersByTimeAsync(0);
      vi.setSystemTime(expiresAt);
      rejectVerification(new Error("backend offline"));
      await refresh;
      expect(client.entitled("pro")).toBe(false);
    } finally {
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("limits a grant retained after failed verification to the replacement receipt's expiry", async () => {
    vi.useFakeTimers();
    const native = store();
    native.set([transaction]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    try {
      await client.ready;
      const expiresAt = Date.now() + 1000;
      native.adapter.current = async () => [{ ...transaction, receipt: "replacement", expiresAt }];
      verify.mockRejectedValue(new Error("backend offline"));
      await expect(client.refresh()).rejects.toThrow("backend offline");
      expect(client.entitled("pro")).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(client.getSnapshot().pro).toBe(false);
    } finally {
      client.dispose();
      vi.useRealTimers();
    }
  });
  it.each([
    [
      "the replacement receipt expires",
      (now: number) => [{ ...transaction, receipt: "replacement", expiresAt: now + 10 }],
    ],
    [
      "a renewal under a new id expires",
      (now: number) => [{ ...transaction, id: "t2", receipt: "renewal", expiresAt: now + 10 }],
    ],
    ["the purchase is revoked", () => [{ ...transaction, receipt: "resigned", revoked: true }]],
    [
      "the store no longer lists the purchase",
      () => [{ ...transaction, id: "coins", productId: "coins", receipt: "unrelated" }],
    ],
  ])("ends access while verification never answers once %s", async (_, replacement) => {
    vi.useFakeTimers();
    const native = store();
    native.set([transaction]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    try {
      await client.ready;
      expect(client.entitled("pro")).toBe(true);
      const owned = replacement(Date.now());
      native.adapter.current = async () => owned;
      verify.mockImplementation(() => new Promise(() => {}));
      void client.refresh();
      await vi.advanceTimersByTimeAsync(30);
      expect(client.getSnapshot().pro).toBe(false);
      expect(client.entitled("pro")).toBe(false);
    } finally {
      client.dispose();
      vi.useRealTimers();
    }
  });
  it.each([
    ["a new receipt", { receipt: "renewed" }],
    ["a renewal under a new id", { id: "t2", receipt: "renewed" }],
    ["another product of the same entitlement", { id: "t2", productId: "lifetime", receipt: "upgrade" }],
  ])("keeps access while %s is being verified and after it is confirmed", async (_, change) => {
    vi.useFakeTimers();
    const native = store();
    native.set([{ ...transaction, expiresAt: Date.now() + 1000 }]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    try {
      await client.ready;
      const seen: boolean[] = [];
      client.subscribe(() => seen.push(client.getSnapshot().pro));
      const owned = [{ ...transaction, expiresAt: Date.now() + 5000, ...change }];
      native.adapter.current = async () => owned;
      let confirm!: (verified: boolean) => void;
      verify.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)));
      const refresh = client.refresh();
      await vi.advanceTimersByTimeAsync(500);
      expect(client.entitled("pro")).toBe(true);
      confirm(true);
      await refresh;
      await vi.advanceTimersByTimeAsync(2000);
      expect(client.entitled("pro")).toBe(true);
      expect(seen).toEqual([]);
    } finally {
      client.dispose();
      vi.useRealTimers();
    }
  });
  it.each([false, true])(
    "retains only entitlements covered by a pending replacement (revoked: %s)",
    async (revoked) => {
      vi.useFakeTimers();
      const native = store();
      native.set([transaction]);
      const replacement = { ...transaction, id: "t2", productId: "lifetime", receipt: "upgrade" };
      const verdict = pendingVerdict();
      const verify = async (purchase: PurchaseTransaction) => (purchase.id === replacement.id ? verdict.promise : true);
      const entitlements = { ...config.entitlements, extra: ["pro_yearly"] };
      const client = createPurchases({ ...config, entitlements, verify }, native.adapter);
      try {
        await client.ready;
        expect(client.getSnapshot()).toEqual({ pro: true, extra: true });
        native.adapter.current = async () => (revoked ? [{ ...transaction, revoked }, replacement] : [replacement]);
        const refresh = client.refresh();
        await vi.advanceTimersByTimeAsync(0);
        expect(client.getSnapshot()).toEqual({ pro: true, extra: false });
        verdict.resolve(true);
        await refresh;
        expect(client.getSnapshot()).toEqual({ pro: true, extra: false });
      } finally {
        verdict.resolve(true);
        client.dispose();
        vi.useRealTimers();
      }
    },
  );
  it.each(["coins", "unknown"])(
    "does not retain access for an ineligible replacement product %s",
    async (productId) => {
      vi.useFakeTimers();
      const native = store();
      native.set([transaction]);
      const verdict = pendingVerdict();
      const verify = async (purchase: PurchaseTransaction) => (purchase.id === "t1" ? true : verdict.promise);
      const entitlements = { pro: ["pro_yearly", productId] };
      const client = createPurchases({ ...config, entitlements, verify }, native.adapter);
      try {
        await client.ready;
        expect(client.entitled("pro")).toBe(true);
        const seen: boolean[] = [];
        client.subscribe(() => seen.push(client.getSnapshot().pro));
        native.adapter.current = async () => [
          { ...transaction, id: "t2", productId, receipt: "replacement" },
          { ...transaction, id: "t3", productId: "lifetime", receipt: "unrelated" },
        ];
        const refresh = client.refresh();
        await vi.advanceTimersByTimeAsync(0);
        expect(client.getSnapshot().pro).toBe(false);
        verdict.resolve(true);
        await refresh;
        expect(seen).toEqual([false]);
      } finally {
        verdict.resolve(true);
        client.dispose();
        vi.useRealTimers();
      }
    },
  );
  it.each([false, true])(
    "publishes a confirmed renewal while unrelated verification waits (listed first: %s)",
    async (first) => {
      vi.useFakeTimers();
      const native = store();
      native.set([{ ...transaction, expiresAt: Date.now() + 1000 }]);
      const renewal = { ...transaction, id: "renewal", receipt: "renewed", expiresAt: Date.now() + 5000 };
      const unrelated = { ...transaction, id: "unrelated", productId: "lifetime" };
      const renewed = pendingVerdict();
      const other = pendingVerdict();
      const verify = async (purchase: PurchaseTransaction) => {
        if (purchase.id === renewal.id) return renewed.promise;
        if (purchase.id === unrelated.id) return other.promise;
        return true;
      };
      const entitlements = { pro: ["pro_yearly"], extra: ["lifetime"] };
      const client = createPurchases({ ...config, entitlements, verify }, native.adapter);
      try {
        await client.ready;
        native.adapter.current = async () => (first ? [renewal, unrelated] : [unrelated, renewal]);
        const refresh = client.refresh();
        await vi.advanceTimersByTimeAsync(0);
        renewed.resolve(true);
        await vi.advanceTimersByTimeAsync(1001);
        expect(client.getSnapshot()).toEqual({ pro: true, extra: false });
        other.resolve(true);
        await refresh;
        expect(client.getSnapshot()).toEqual({ pro: true, extra: true });
      } finally {
        renewed.resolve(true);
        other.resolve(true);
        client.dispose();
        vi.useRealTimers();
      }
    },
  );
  it.each(["revoked", "expired"] as const)(
    "applies a later %s store answer before an older verification settles",
    async (status) => {
      vi.useFakeTimers();
      const native = store();
      native.set([transaction]);
      const pending = { ...transaction, receipt: "pending" };
      const verdict = pendingVerdict();
      const verify = async (purchase: PurchaseTransaction) =>
        purchase.receipt === pending.receipt ? verdict.promise : true;
      const client = createPurchases({ ...config, verify }, native.adapter);
      try {
        await client.ready;
        native.adapter.current = async () => [pending];
        const older = client.refresh();
        await vi.advanceTimersByTimeAsync(0);
        expect(client.entitled("pro")).toBe(true);
        native.adapter.current = async () => [
          status === "revoked" ? { ...pending, revoked: true } : { ...pending, expiresAt: Date.now() - 1 },
        ];
        const later = client.refresh();
        await vi.advanceTimersByTimeAsync(0);
        expect(client.getSnapshot().pro).toBe(false);
        verdict.resolve(true);
        await Promise.all([older, later]);
        expect(client.getSnapshot().pro).toBe(false);
        expect(native.adapter.finish).toHaveBeenCalledTimes(1);
      } finally {
        verdict.resolve(true);
        client.dispose();
        vi.useRealTimers();
      }
    },
  );
  it.each([false, true])("settles pending verification on dispose (already started: %s)", async (started) => {
    vi.useFakeTimers();
    const native = store();
    native.set([transaction]);
    const verdict = pendingVerdict();
    const verify = vi.fn(() => verdict.promise);
    const client = createPurchases({ ...config, verify }, native.adapter);
    try {
      let settled = false;
      const ready = client.ready.then(() => {
        settled = true;
      });
      if (started) {
        await vi.advanceTimersByTimeAsync(0);
        expect(verify).toHaveBeenCalledTimes(1);
      }
      const queued = client.refresh();
      client.dispose();
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(true);
      expect(verify).toHaveBeenCalledTimes(started ? 1 : 0);
      verdict.resolve(true);
      await Promise.all([ready, queued]);
      expect(client.getSnapshot().pro).toBe(false);
      expect(native.adapter.finish).not.toHaveBeenCalled();
    } finally {
      verdict.resolve(true);
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("keeps access when the store revokes a purchase and lists its replacement in the same refresh", async () => {
    vi.useFakeTimers();
    const native = store();
    native.set([transaction]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    try {
      await client.ready;
      const seen: boolean[] = [];
      client.subscribe(() => seen.push(client.getSnapshot().pro));
      const owned = [
        { ...transaction, revoked: true },
        { ...transaction, id: "t2", productId: "lifetime", receipt: "replacement" },
      ];
      native.adapter.current = async () => owned;
      let confirm!: (verified: boolean) => void;
      verify.mockImplementation(() => new Promise((resolve) => (confirm = resolve)));
      const refresh = client.refresh();
      await vi.advanceTimersByTimeAsync(30);
      expect(client.entitled("pro")).toBe(true);
      confirm(true);
      await vi.advanceTimersByTimeAsync(0);
      confirm(true);
      await refresh;
      expect(client.entitled("pro")).toBe(true);
      expect(seen).not.toContain(false);
    } finally {
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("keeps every product of one purchase when its verification fails", async () => {
    const native = store();
    const both = (receipt: string) => [
      { ...transaction, receipt },
      { ...transaction, receipt, productId: "lifetime" },
    ];
    native.set(both("signed"));
    const verify = vi.fn(async () => true);
    const entitlements = { yearly: ["pro_yearly"], forever: ["lifetime"] } as const;
    const client = createPurchases({ products: config.products, entitlements, verify }, native.adapter);
    await client.ready;
    native.adapter.current = async () => both("resigned");
    verify.mockRejectedValue(new Error("backend offline"));
    await expect(client.refresh()).rejects.toThrow("backend offline");
    expect(client.getSnapshot()).toEqual({ yearly: true, forever: true });
    client.dispose();
  });
  it("does not consume background purchases with verification alone or buy without delivery", async () => {
    const native = store();
    native.set([{ ...transaction, productId: "coins" }]);
    const client = createPurchases({ ...config, verify: async () => true }, native.adapter);
    await client.ready;
    await client.restore();
    expect(native.adapter.finish).not.toHaveBeenCalled();
    await expect(client.buy("coins")).rejects.toThrow("deliver");
    expect(native.adapter.finish).not.toHaveBeenCalled();
    client.dispose();
  });
  it("waits for durable delivery before finishing an explicit consumable purchase", async () => {
    const native = store();
    let complete!: () => void;
    const delivery = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const deliver = vi.fn(() => delivery);
    const client = createPurchases({ ...config, deliver }, native.adapter);
    await client.ready;
    const buying = client.buy("coins");
    await vi.waitFor(() =>
      expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ id: "t1", productId: "coins" })),
    );
    expect(native.adapter.finish).not.toHaveBeenCalled();
    complete();
    expect(await buying).toBe("purchased");
    expect(native.adapter.finish).toHaveBeenCalledWith("t1");
    client.dispose();
  });
  it("finishes a consumable once when a purchase and refresh await the same receipt", async () => {
    vi.useFakeTimers();
    const native = store();
    const verdict = pendingVerdict();
    const verify = vi.fn(() => verdict.promise);
    const deliver = vi.fn(async () => {});
    const client = createPurchases({ ...config, verify, deliver }, native.adapter);
    try {
      await client.ready;
      const buying = client.buy("coins");
      await vi.advanceTimersByTimeAsync(0);
      const refreshing = client.refresh();
      await vi.advanceTimersByTimeAsync(0);
      verdict.resolve(true);
      expect(await buying).toBe("purchased");
      await refreshing;
      expect(verify).toHaveBeenCalledTimes(1);
      expect(deliver).toHaveBeenCalledTimes(1);
      expect(native.adapter.finish).toHaveBeenCalledTimes(1);
    } finally {
      verdict.resolve(true);
      client.dispose();
      vi.useRealTimers();
    }
  });
  it.each([false, true])(
    "leaves a mixed purchase unfinished after failed delivery (consumable first: %s)",
    async (first) => {
      const native = store();
      const coins = { ...transaction, productId: "coins" };
      const unrelated = { ...transaction, id: "t2", productId: "lifetime" };
      native.set(first ? [coins, transaction, unrelated] : [transaction, coins, unrelated]);
      const deliver = vi.fn(async () => {
        throw new Error("delivery offline");
      });
      const client = createPurchases({ ...config, deliver }, native.adapter);
      try {
        await expect(client.ready).rejects.toThrow("delivery offline");
        expect(client.entitled("pro")).toBe(true);
        expect(native.adapter.finish).toHaveBeenCalledTimes(1);
        expect(native.adapter.finish).toHaveBeenCalledWith("t2");
      } finally {
        client.dispose();
      }
    },
  );
  it.each(["missing delivery", "unverified", "revoked", "expired"] as const)(
    "leaves a mixed purchase unfinished when its consumable has %s",
    async (scenario) => {
      const native = store();
      native.set([
        transaction,
        {
          ...transaction,
          productId: "coins",
          verified: scenario !== "unverified",
          revoked: scenario === "revoked",
          expiresAt: scenario === "expired" ? Date.now() - 1 : undefined,
        },
      ]);
      const deliver = vi.fn(async () => {});
      const client = createPurchases(scenario === "missing delivery" ? config : { ...config, deliver }, native.adapter);
      try {
        await client.ready;
        expect(client.entitled("pro")).toBe(true);
        expect(deliver).not.toHaveBeenCalled();
        expect(native.adapter.finish).not.toHaveBeenCalled();
      } finally {
        client.dispose();
      }
    },
  );
  it("finishes a shared token once after all its consumables are delivered", async () => {
    const native = store();
    const coins = { ...transaction, productId: "coins" };
    const gems = { ...transaction, productId: "gems" };
    native.set([transaction, coins, gems]);
    const delivered: string[] = [];
    const deliver = vi.fn(async (purchase: PurchaseTransaction) => {
      await Promise.resolve();
      delivered.push(purchase.productId);
    });
    const finish = vi.fn(async () => {
      expect(delivered.toSorted()).toEqual(["coins", "gems"]);
    });
    native.adapter.finish = finish;
    const products = { ...config.products, gems: "consumable" } as const;
    const client = createPurchases({ ...config, products, deliver }, native.adapter);
    try {
      await client.ready;
      expect(finish).toHaveBeenCalledExactlyOnceWith(transaction.id);
    } finally {
      client.dispose();
    }
  });
  it("leaves a mixed token unfinished when a consumable expires during delivery", async () => {
    vi.useFakeTimers();
    const native = store();
    const expiresAt = Date.now() + 1000;
    native.set([transaction, { ...transaction, productId: "coins", expiresAt }]);
    const delivery = pendingVerdict();
    const deliver = vi.fn(async () => {
      await delivery.promise;
    });
    const client = createPurchases({ ...config, deliver }, native.adapter);
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(deliver).toHaveBeenCalledTimes(1);
      vi.setSystemTime(expiresAt);
      delivery.resolve(true);
      await client.ready;
      expect(native.adapter.finish).not.toHaveBeenCalled();
    } finally {
      delivery.resolve(true);
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("shares failed delivery of a mixed token until a later refresh retries", async () => {
    vi.useFakeTimers();
    const native = store();
    const owned = [transaction, { ...transaction, productId: "coins" }];
    native.adapter.buy = async () => ({ status: "purchased", transactions: owned });
    const verdict = pendingVerdict();
    const verify = vi.fn(async (purchase: PurchaseTransaction) =>
      purchase.productId === "coins" ? verdict.promise : true,
    );
    const deliver = vi.fn(async () => {}).mockRejectedValueOnce(new Error("delivery offline"));
    const client = createPurchases({ ...config, verify, deliver }, native.adapter);
    try {
      await client.ready;
      const buying = expect(client.buy("coins")).rejects.toThrow("delivery offline");
      await vi.advanceTimersByTimeAsync(0);
      native.adapter.current = async () => owned;
      const refreshing = expect(client.refresh()).rejects.toThrow("delivery offline");
      await vi.advanceTimersByTimeAsync(0);
      verdict.resolve(true);
      await Promise.all([buying, refreshing]);
      expect(deliver).toHaveBeenCalledTimes(1);
      expect(native.adapter.finish).not.toHaveBeenCalled();
      await client.refresh();
      expect(verify).toHaveBeenCalledTimes(2);
      expect(deliver).toHaveBeenCalledTimes(2);
      expect(native.adapter.finish).toHaveBeenCalledExactlyOnceWith(transaction.id);
    } finally {
      verdict.resolve(true);
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("waits for the latest verification before delivering a mixed token", async () => {
    vi.useFakeTimers();
    const native = store();
    const owned = [transaction, { ...transaction, productId: "coins" }];
    native.adapter.buy = async () => ({ status: "purchased", transactions: owned });
    const initialVerdict = pendingVerdict();
    const refreshedVerdict = pendingVerdict();
    const read = pendingVerdict();
    const verifyCoins = vi.fn(() => refreshedVerdict.promise).mockImplementationOnce(() => initialVerdict.promise);
    const verify = async (purchase: PurchaseTransaction) => (purchase.productId === "coins" ? verifyCoins() : true);
    const deliver = vi.fn(async () => {});
    const client = createPurchases({ ...config, verify, deliver }, native.adapter);
    try {
      await client.ready;
      const buying = client.buy("coins");
      await vi.advanceTimersByTimeAsync(0);
      native.adapter.current = async () => {
        await read.promise;
        return owned;
      };
      const refresh = client.refresh();
      await vi.advanceTimersByTimeAsync(0);
      initialVerdict.resolve(true);
      await vi.advanceTimersByTimeAsync(0);
      vi.setSystemTime(Date.now() + 60 * 60 * 1000 + 1);
      read.resolve(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(verifyCoins).toHaveBeenCalledTimes(2);
      expect(deliver).not.toHaveBeenCalled();
      refreshedVerdict.resolve(false);
      await Promise.all([buying, refresh]);
      expect(native.adapter.finish).not.toHaveBeenCalled();
    } finally {
      initialVerdict.resolve(true);
      refreshedVerdict.resolve(false);
      read.resolve(true);
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("keeps successful delivery when a refresh overlaps another consumable's verification", async () => {
    vi.useFakeTimers();
    const native = store();
    const coins = { ...transaction, productId: "coins" };
    const gems = { ...transaction, productId: "gems" };
    const owned = [transaction, coins, gems];
    native.adapter.buy = async () => ({ status: "purchased", transactions: owned });
    const verdict = pendingVerdict();
    const verify = async (purchase: PurchaseTransaction) => (purchase.productId === "gems" ? verdict.promise : true);
    const deliver = vi.fn(async (_purchase: PurchaseTransaction) => {});
    const products = { ...config.products, gems: "consumable" } as const;
    const finish = vi.fn(async () => {});
    native.adapter.finish = finish;
    const client = createPurchases({ ...config, products, verify, deliver }, native.adapter);
    try {
      await client.ready;
      const buying = client.buy("coins");
      await vi.advanceTimersByTimeAsync(0);
      expect(deliver).toHaveBeenCalledExactlyOnceWith(coins);
      native.adapter.current = async () => owned;
      const refreshing = client.refresh();
      await vi.advanceTimersByTimeAsync(0);
      expect(finish).not.toHaveBeenCalled();
      verdict.resolve(true);
      await Promise.all([buying, refreshing]);
      expect(deliver.mock.calls).toEqual([[coins], [gems]]);
      expect(finish).toHaveBeenCalledExactlyOnceWith(transaction.id);
    } finally {
      verdict.resolve(true);
      client.dispose();
      vi.useRealTimers();
    }
  });
  it("finishes a mixed token once when a queued refresh still reports it after completion", async () => {
    vi.useFakeTimers();
    const native = store();
    const coins = { ...transaction, productId: "coins" };
    const owned = [transaction, coins];
    native.adapter.buy = async () => ({ status: "purchased", transactions: owned });
    native.adapter.current = async () => owned;
    const deliver = vi.fn(async () => {});
    const completion = pendingVerdict();
    const finish = vi.fn(async () => {
      await completion.promise;
    });
    native.adapter.finish = finish;
    const client = createPurchases({ ...config, deliver }, native.adapter);
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(finish).toHaveBeenCalledExactlyOnceWith(transaction.id);
      const refresh = client.refresh();
      completion.resolve(true);
      await Promise.all([client.ready, refresh]);
      expect(deliver).toHaveBeenCalledExactlyOnceWith(coins);
      expect(finish).toHaveBeenCalledExactlyOnceWith(transaction.id);
    } finally {
      completion.resolve(true);
      client.dispose();
      vi.useRealTimers();
    }
  });
  it.each(["rejects", "denies"] as const)(
    "verifies products independently when their shared receipt %s for one",
    async (mode) => {
      const native = store();
      const lifetime = { ...transaction, productId: "lifetime" };
      native.set([transaction, lifetime]);
      const entitlements = { yearly: ["pro_yearly"], forever: ["lifetime"] };
      const verify = vi.fn(async (purchase: PurchaseTransaction) => {
        if (purchase.productId === "lifetime") return true;
        if (mode === "rejects") throw new Error("backend offline");
        return false;
      });
      const client = createPurchases({ ...config, entitlements, verify }, native.adapter);
      try {
        if (mode === "rejects") await expect(client.ready).rejects.toThrow("backend offline");
        else await client.ready;
        expect(client.getSnapshot()).toEqual({ yearly: false, forever: true });
        expect(verify).toHaveBeenCalledWith(lifetime);
        native.adapter.current = async () => [lifetime];
        await client.refresh();
        expect(verify).toHaveBeenCalledTimes(2);
      } finally {
        client.dispose();
      }
    },
  );
  it("does not reuse a cached verdict for another product of the same purchase", async () => {
    const native = store();
    native.set([transaction]);
    const lifetime = { ...transaction, productId: "lifetime" };
    const entitlements = { yearly: ["pro_yearly"], forever: ["lifetime"] };
    const verify = vi.fn(async (purchase: PurchaseTransaction) => purchase.productId === "pro_yearly");
    const client = createPurchases({ ...config, entitlements, verify }, native.adapter);
    try {
      await client.ready;
      native.adapter.current = async () => [transaction, lifetime];
      await client.refresh();
      expect(client.getSnapshot()).toEqual({ yearly: true, forever: false });
      expect(verify).toHaveBeenCalledTimes(2);
    } finally {
      client.dispose();
    }
  });
  it("offers failed delivery again on launch and safely retries after finish fails", async () => {
    const native = store();
    native.set([{ ...transaction, productId: "coins" }]);
    const delivered = new Set<string>();
    let credits = 0;
    const deliver = vi.fn(async (purchase: PurchaseTransaction) => {
      if (!delivered.has(purchase.id)) {
        delivered.add(purchase.id);
        credits += 100;
      }
    });
    deliver.mockRejectedValueOnce(new Error("delivery offline"));
    const first = createPurchases({ ...config, deliver }, native.adapter);
    await expect(first.ready).rejects.toThrow("delivery offline");
    expect(native.adapter.finish).not.toHaveBeenCalled();
    first.dispose();
    native.adapter.finish = vi.fn().mockRejectedValueOnce(new Error("finish offline")).mockResolvedValue(undefined);
    const next = createPurchases({ ...config, deliver }, native.adapter);
    await expect(next.ready).rejects.toThrow("finish offline");
    expect(credits).toBe(100);
    await next.refresh();
    expect(credits).toBe(100);
    expect(deliver).toHaveBeenCalledTimes(3);
    expect(native.adapter.finish).toHaveBeenCalledTimes(2);
    next.dispose();
  });
  it("never delivers unverified, revoked or expired consumables", async () => {
    const native = store();
    native.set([
      { ...transaction, productId: "coins", verified: false },
      { ...transaction, id: "revoked", productId: "coins", revoked: true },
      { ...transaction, id: "expired", productId: "coins", expiresAt: Date.now() - 1 },
    ]);
    const deliver = vi.fn(async () => {});
    const client = createPurchases({ ...config, deliver }, native.adapter);
    await client.ready;
    expect(deliver).not.toHaveBeenCalled();
    expect(native.adapter.finish).not.toHaveBeenCalled();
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
  it("does not finish a receipt the latest store answer marks unverified", async () => {
    const native = store();
    const current = vi
      .fn<() => Promise<PurchaseTransaction[]>>()
      .mockResolvedValueOnce([transaction])
      .mockResolvedValue([{ ...transaction, verified: false }]);
    native.adapter.current = current;
    const client = createPurchases(config, native.adapter);
    try {
      await Promise.all([client.ready, client.refresh()]);
      expect(client.getSnapshot().pro).toBe(false);
      expect(native.adapter.finish).not.toHaveBeenCalled();
    } finally {
      client.dispose();
    }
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
  it("grants the other entitlements when one transaction fails delivery", async () => {
    const native = store();
    native.set([transaction, { ...transaction, id: "t2", productId: "coins" }]);
    const deliver = vi.fn(async () => {
      throw new Error("delivery offline");
    });
    const client = createPurchases({ ...config, deliver }, native.adapter);
    await expect(client.ready).rejects.toThrow("delivery offline");
    expect(client.getSnapshot().pro).toBe(true);
    client.dispose();
  });
  it("a purchase succeeds when another owned transaction fails verification", async () => {
    const native = store();
    native.adapter.buy = async (id) => ({
      status: "purchased",
      transactions: [
        { ...transaction, productId: id },
        { ...transaction, id: "t2", productId: "lifetime", verified: false },
      ],
    });
    const client = createPurchases(config, native.adapter);
    await client.ready;
    await expect(client.buy("pro_yearly")).resolves.toBe("purchased");
    expect(client.getSnapshot().pro).toBe(true);
    native.adapter.buy = async (id) => ({
      status: "purchased",
      transactions: [{ ...transaction, id: "t3", productId: id, verified: false }],
    });
    await expect(client.buy("lifetime")).rejects.toThrow("verification failed");
    client.dispose();
  });
  it("asks the backend once per transaction and receipt across refreshes", async () => {
    const native = store();
    native.set([transaction]);
    const verify = vi.fn(async () => true);
    const client = createPurchases({ ...config, verify }, native.adapter);
    await client.ready;
    await client.refresh();
    await client.refresh();
    expect(verify).toHaveBeenCalledTimes(1);
    native.set([{ ...transaction, receipt: "renewed" }]);
    await client.refresh();
    expect(verify).toHaveBeenCalledTimes(2);
    client.dispose();
  });
});
