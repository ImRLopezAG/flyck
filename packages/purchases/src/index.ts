import { useEffect, useState, useSyncExternalStore } from "react";
import "./augment";
import { purchasesClient } from "./connect";
import type { EntitlementName, ProductId, StoreProduct } from "./types";
export { definePurchases } from "./types";
export type * from "./types";
export { requireEntitlement } from "./requireEntitlement";
export const purchases = {
  buy: (id: ProductId) => purchasesClient().buy(id),
  restore: () => purchasesClient().restore(),
  manageSubscriptions: () => purchasesClient().manageSubscriptions(),
  /** Where the latest ownership refresh failed, or `undefined` when it succeeded. */
  lastError: () => purchasesClient().lastError(),
};
export function useEntitlements(): Readonly<Record<EntitlementName, boolean>> {
  const client = purchasesClient();
  return useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot) as Readonly<
    Record<EntitlementName, boolean>
  >;
}
/** Loading/error state keeps a failed store request distinct from an empty product list. */
export function useProducts(ids: readonly ProductId[]) {
  const key = JSON.stringify(ids);
  const [state, setState] = useState<{ products: StoreProduct[]; loading: boolean; error?: unknown }>({
    products: [],
    loading: true,
  });
  useEffect(() => {
    let current = true;
    setState({ products: [], loading: true });
    void purchasesClient()
      .products(JSON.parse(key))
      .then(
        (products) => {
          if (current) setState({ products, loading: false });
        },
        (error: unknown) => {
          if (current) setState({ products: [], loading: false, error });
        },
      );
    return () => {
      current = false;
    };
  }, [key]);
  return state;
}
