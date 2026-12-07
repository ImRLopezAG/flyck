import type { PurchasesAdapter, PurchasesOptions, PurchaseTransaction } from "./types";

export type PurchaseErrorCode = "store-unavailable" | "verification" | "delivery";
/** Tags a failure with where it happened so logs can say so without printing the rejection itself. */
export class PurchaseFailure extends Error {
  constructor(
    readonly code: PurchaseErrorCode,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : "flyck: purchase failed.", { cause });
  }
}
const tag = (code: PurchaseErrorCode, error: unknown) =>
  error instanceof PurchaseFailure ? error : new PurchaseFailure(code, error);
/** Store ownership is the source of truth. Nothing persisted in JS can grant an entitlement. */
export function createPurchases<T extends PurchasesOptions>(
  options: T,
  adapter: PurchasesAdapter,
  track: (name: string, properties: Record<string, string>) => void = () => {},
) {
  type State = { readonly [K in keyof T["entitlements"]]: boolean };
  let snapshot = Object.fromEntries(Object.keys(options.entitlements).map((name) => [name, false])) as State;
  const listeners = new Set<() => void>();
  let queue = Promise.resolve();
  let disposed = false;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let grants: PurchaseTransaction[] = [];
  function publishGrants() {
    if (disposed) return;
    clearTimeout(expiryTimer);
    grants = grants.filter((transaction) => transaction.expiresAt === undefined || transaction.expiresAt > Date.now());
    const active = new Set(grants.map((transaction) => transaction.productId));
    const expires = grants.flatMap((transaction) =>
      transaction.expiresAt === undefined ? [] : [transaction.expiresAt],
    );
    if (expires.length > 0)
      expiryTimer = setTimeout(
        () => {
          // Local expiry must not wait for the network or the serialized store queue.
          publishGrants();
          void refresh().catch(() => {});
        },
        Math.min(2_147_483_647, Math.max(1, Math.min(...expires) - Date.now())),
      );
    const next = Object.fromEntries(
      Object.entries(options.entitlements).map(([name, ids]) => [name, ids.some((id) => active.has(id))]),
    ) as State;
    if (Object.keys(next).some((key) => next[key] !== snapshot[key])) {
      snapshot = next;
      for (const listener of listeners) listener();
    }
  }
  async function apply(transactions: PurchaseTransaction[], buying?: string) {
    const verifiedGrants: PurchaseTransaction[] = [];
    for (const transaction of transactions) {
      if (!Object.hasOwn(options.products, transaction.productId)) continue;
      let verified: boolean;
      try {
        verified = options.verify === undefined ? transaction.verified : await options.verify(transaction);
      } catch (error) {
        throw tag("verification", error);
      }
      if (!verified) {
        if (buying) throw new PurchaseFailure("verification", new Error("flyck: purchase verification failed."));
        continue;
      }
      if (transaction.revoked || (transaction.expiresAt !== undefined && transaction.expiresAt <= Date.now())) continue;
      if (options.products[transaction.productId] !== "consumable") verifiedGrants.push(transaction);
      if (options.products[transaction.productId] === "consumable") {
        if (options.deliver === undefined) continue;
        try {
          await options.deliver(transaction);
        } catch (error) {
          throw tag("delivery", error);
        }
      }
      await adapter.finish(transaction.id);
    }
    if (disposed) return;
    grants = verifiedGrants;
    publishGrants();
  }
  // Serialize refreshes and purchases so a pre-purchase snapshot cannot overwrite the grant.
  function serial<R>(work: () => Promise<R>): Promise<R> {
    const result = queue.then(work);
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  let lastError: PurchaseErrorCode | undefined;
  /** Whether ownership is known changes what a guard may trust, so listeners hear it like a grant change. */
  function setLastError(next: PurchaseErrorCode | undefined) {
    const changed = (lastError === undefined) !== (next === undefined);
    lastError = next;
    if (changed && !disposed) for (const listener of listeners) listener();
  }
  const refresh = () =>
    serial(async () => {
      try {
        await apply(await adapter.current());
        setLastError(undefined);
      } catch (error) {
        setLastError(tag("store-unavailable", error).code);
        throw tag("store-unavailable", error);
      }
    });
  const stop = adapter.subscribe(() => {
    void refresh().catch(() => {});
  });
  const ready = refresh();
  return {
    ready,
    refresh,
    /** The failure class of the latest refresh, or `undefined` once one succeeds. Subscribers hear when it starts or stops failing. */
    lastError: () => lastError,
    getSnapshot: () => snapshot,
    /**
     * Whether the last definite store answer granted `name` and that grant has not expired by now.
     * A failed refresh leaves the cached grants in place; a definite answer replaces them.
     */
    entitled(name: string) {
      publishGrants();
      return Object.hasOwn(snapshot, name) && snapshot[name as keyof State];
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    products: (ids: readonly (keyof T["products"] & string)[]) => adapter.products(ids),
    buy(id: keyof T["products"] & string) {
      if (!Object.hasOwn(options.products, id)) return Promise.reject(new Error(`Unknown purchase product: ${id}`));
      if (options.products[id] === "consumable" && options.deliver === undefined)
        return Promise.reject(new Error("flyck: buying consumables requires a durable deliver callback."));
      return serial(async () => {
        const result = await adapter.buy(id);
        if (result.status === "purchased") {
          if (!result.transactions.some((transaction) => transaction.productId === id))
            throw new Error("flyck: purchase verification returned no transaction.");
          // The native result includes the complete current ownership set, not just this product.
          await apply(result.transactions, id);
        }
        track("purchase", { productId: id, status: result.status });
        return result.status;
      });
    },
    restore: () =>
      serial(async () => {
        await apply(await adapter.restore());
        track("purchase_restore", {});
      }),
    manageSubscriptions: () => adapter.manageSubscriptions(),
    dispose() {
      disposed = true;
      clearTimeout(expiryTimer);
      stop();
      listeners.clear();
    },
  };
}
export type PurchasesClient = ReturnType<typeof createPurchases>;
