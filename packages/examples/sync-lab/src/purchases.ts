import { definePurchases } from "nitro-router/purchases";
import { MMKV } from "nitro-mmkv";
import { useSyncExternalStore } from "react";

let coins: MMKV | undefined;
const coinStore = () => (coins ??= new MMKV({ id: "sync-lab.coins" }));
const listeners = new Set<() => void>();
// The persisted IDs are the credits: one write records both delivery and its deduplication key.
function deliveredCoins(): string[] {
  return JSON.parse(coinStore().getString("deliveries") ?? "[]");
}
const balance = () => deliveredCoins().length * 100;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useCoinBalance = () => useSyncExternalStore(subscribe, balance, balance);

/** IDs match Purchases.storekit; Play uses the same IDs in a configured test track. */
export const purchaseOptions = definePurchases({
  products: { pro_yearly: "subscription", pro_lifetime: "nonConsumable", coins: "consumable" },
  entitlements: { pro: ["pro_yearly", "pro_lifetime"] },
  async deliver(transaction) {
    if (transaction.productId !== "coins") throw new Error("Unknown consumable");
    const delivered = deliveredCoins();
    if (delivered.includes(transaction.id)) return;
    // A failed write throws, leaving the store transaction unfinished for retry.
    coinStore().set("deliveries", JSON.stringify([...delivered, transaction.id]));
    for (const listener of listeners) listener();
  },
});

declare module "nitro-router" {
  interface Register {
    purchases: typeof purchaseOptions;
  }
}
