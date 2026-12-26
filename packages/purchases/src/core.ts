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
/** How long a backend verdict is reused before the backend is asked again. */
const VERDICT_TTL = 60 * 60 * 1000;
const tag = (code: PurchaseErrorCode, error: unknown) =>
  error instanceof PurchaseFailure ? error : new PurchaseFailure(code, error);
/** Store ownership is the source of truth. Nothing persisted in JS can grant an entitlement. */
export function createPurchases<T extends PurchasesOptions>(
  options: T,
  adapter: PurchasesAdapter,
  track: (name: string, properties: Record<string, string>) => void = () => {},
) {
  type State = { readonly [K in keyof T["entitlements"]]: boolean };
  type Grant = PurchaseTransaction & { entitlement: string };
  const entitlements = Object.entries(options.entitlements);
  let snapshot = Object.fromEntries(entitlements.map(([name]) => [name, false])) as State;
  const listeners = new Set<() => void>();
  let queue = Promise.resolve();
  let disposed = false;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let grants: Grant[] = [];
  function publishGrants() {
    if (disposed) return;
    clearTimeout(expiryTimer);
    grants = grants.filter((transaction) => transaction.expiresAt === undefined || transaction.expiresAt > Date.now());
    const active = new Set(grants.map((grant) => grant.entitlement));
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
    const next = Object.fromEntries(entitlements.map(([name]) => [name, active.has(name)])) as State;
    if (Object.keys(next).some((key) => next[key] !== snapshot[key])) {
      snapshot = next;
      for (const listener of listeners) listener();
    }
  }
  /**
   * Backend verdicts by transaction id and receipt, so a refresh does not ask the backend again for
   * every owned transaction. An entry expires so a backend-side revocation is still seen.
   */
  const verdicts = new Map<string, { verified: boolean; at: number }>();
  const pendingVerdicts = new Map<
    string,
    { promise: Promise<boolean | undefined>; resolve: (verified: boolean | undefined) => void }
  >();
  async function verifyOnce(transaction: PurchaseTransaction): Promise<boolean | undefined> {
    if (options.verify === undefined) return transaction.verified;
    const key = `${transaction.id}\0${transaction.receipt}`;
    const known = verdicts.get(key);
    if (known !== undefined && Date.now() - known.at < VERDICT_TTL) return known.verified;
    const existing = pendingVerdicts.get(key);
    if (existing !== undefined) return existing.promise;
    let resolve!: (verified: boolean | undefined) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<boolean | undefined>((accept, fail) => {
      resolve = accept;
      reject = fail;
    });
    pendingVerdicts.set(key, { promise, resolve });
    try {
      void options.verify(transaction).then(resolve, reject);
      const verified = await promise;
      if (verified !== undefined && !disposed) verdicts.set(key, { verified, at: Date.now() });
      return verified;
    } finally {
      pendingVerdicts.delete(key);
    }
  }
  /** The store can withdraw ownership even when the backend cannot verify the new receipt. */
  const withdrawn = (transaction: PurchaseTransaction) =>
    transaction.revoked || (transaction.expiresAt !== undefined && transaction.expiresAt <= Date.now());
  // Google Play gives every product of one purchase the same id.
  const samePurchase = (a: PurchaseTransaction, b: PurchaseTransaction) => a.id === b.id && a.productId === b.productId;
  const canGrant = (transaction: PurchaseTransaction) =>
    Object.hasOwn(options.products, transaction.productId) && options.products[transaction.productId] !== "consumable";
  /**
   * Limits the current grants to what the store still reports, before the backend is asked: it may
   * never answer. A renewal or an upgrade arrives under a new id, so a grant the store no longer
   * lists, or lists as withdrawn, lasts while another owned purchase can grant that entitlement
   * and waits for its verdict. After a verification error, only the same purchase can retain access.
   */
  function limitGrants(previous: Grant[], candidates: Map<PurchaseTransaction, "pending" | "failed">) {
    return previous.flatMap((grant) => {
      const owned = [...candidates].filter(
        ([transaction, status]) =>
          options.entitlements[grant.entitlement]?.includes(transaction.productId) &&
          !withdrawn(transaction) &&
          (status === "pending" || samePurchase(transaction, grant)),
      );
      if (owned.length === 0) return [];
      const expiresAt = Math.min(
        grant.expiresAt ?? Infinity,
        Math.max(...owned.map(([transaction]) => transaction.expiresAt ?? Infinity)),
      );
      return [expiresAt === Infinity ? grant : { ...grant, expiresAt }];
    });
  }
  let latest: { transactions: PurchaseTransaction[]; finished: Set<PurchaseTransaction> } | undefined;
  const finish = (transaction: PurchaseTransaction) =>
    serial(async () => {
      const batch = latest;
      if (disposed || batch === undefined) return;
      const owned = batch.transactions.find(
        (owned) =>
          samePurchase(owned, transaction) &&
          owned.receipt === transaction.receipt &&
          !withdrawn(owned) &&
          (options.verify !== undefined || owned.verified),
      );
      if (owned === undefined || batch.finished.has(owned)) return;
      if (options.products[owned.productId] === "consumable") {
        if (options.deliver === undefined) return;
        try {
          await options.deliver(owned);
        } catch (error) {
          throw tag("delivery", error);
        }
        if (disposed || withdrawn(owned)) return;
      }
      await adapter.finish(owned.id);
      batch.finished.add(owned);
    });
  async function apply(transactions: PurchaseTransaction[], buying?: string) {
    if (disposed) return;
    const batch = { transactions, finished: new Set<PurchaseTransaction>() };
    latest = batch;
    let previous = grants;
    const confirmed: Grant[] = [];
    const candidates = new Map<PurchaseTransaction, "pending" | "failed">();
    const configured = transactions.filter((transaction) => Object.hasOwn(options.products, transaction.productId));
    for (const transaction of configured) {
      if (canGrant(transaction)) candidates.set(transaction, "pending");
    }
    function updateGrants() {
      if (disposed || latest !== batch) return;
      previous = limitGrants(previous, candidates);
      grants = [...previous, ...confirmed];
      publishGrants();
    }
    updateGrants();
    const results = await Promise.allSettled(
      configured.map(async (transaction) => {
        if (disposed) return;
        let verified: boolean | undefined;
        try {
          verified = await verifyOnce(transaction);
        } catch (error) {
          if (candidates.has(transaction)) candidates.set(transaction, "failed");
          updateGrants();
          if (!disposed) throw tag("verification", error);
          return;
        }
        if (disposed) return;
        candidates.delete(transaction);
        if (verified && !withdrawn(transaction) && canGrant(transaction)) {
          for (const [entitlement, products] of entitlements) {
            if (products.includes(transaction.productId)) confirmed.push({ ...transaction, entitlement });
          }
        }
        updateGrants();
        if (!verified && transaction.productId === buying)
          throw new PurchaseFailure("verification", new Error("flyck: purchase verification failed."));
        if (verified && !withdrawn(transaction)) await finish(transaction);
      }),
    );
    // A purchase fails only for the product bought; a refresh reports the first failure.
    const failure = results.find(
      (result, index) =>
        result.status === "rejected" && (buying === undefined || configured[index]?.productId === buying),
    );
    if (failure?.status === "rejected" && !disposed) throw failure.reason;
  }
  // Serialize store operations, but allow a new ownership answer while a verdict is pending.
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
  let refreshId = 0;
  const refresh = async () => {
    const id = ++refreshId;
    try {
      const result = await serial(async () => ({ applying: disposed ? undefined : apply(await adapter.current()) }));
      await result.applying;
      if (id === refreshId && !disposed) setLastError(undefined);
    } catch (error) {
      if (disposed) return;
      const failure = tag("store-unavailable", error);
      if (id === refreshId) setLastError(failure.code);
      throw failure;
    }
  };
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
    async buy(id: keyof T["products"] & string) {
      if (!Object.hasOwn(options.products, id)) throw new Error(`Unknown purchase product: ${id}`);
      if (options.products[id] === "consumable" && options.deliver === undefined)
        throw new Error("flyck: buying consumables requires a durable deliver callback.");
      const { status, applying } = await serial(async () => {
        if (disposed) throw new Error("flyck: purchases are disposed.");
        const result = await adapter.buy(id);
        if (result.status === "purchased") {
          if (!result.transactions.some((transaction) => transaction.productId === id))
            throw new Error("flyck: purchase verification returned no transaction.");
          // The native result includes the complete current ownership set, not just this product.
          return { status: result.status, applying: apply(result.transactions, id) };
        }
        return { status: result.status };
      });
      await applying;
      if (!disposed) track("purchase", { productId: id, status });
      return status;
    },
    restore: async () => {
      const result = await serial(async () => ({ applying: disposed ? undefined : apply(await adapter.restore()) }));
      await result.applying;
      if (!disposed) track("purchase_restore", {});
    },
    manageSubscriptions: () => adapter.manageSubscriptions(),
    dispose() {
      disposed = true;
      // The verifier owns its request. Release this client's waiters even if that request never settles.
      for (const pending of pendingVerdicts.values()) pending.resolve(undefined);
      clearTimeout(expiryTimer);
      stop();
      listeners.clear();
    },
  };
}
export type PurchasesClient = ReturnType<typeof createPurchases>;
