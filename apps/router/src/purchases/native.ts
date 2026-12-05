import { loadHybrid } from "../native/hybrid";
import type { Purchases } from "../specs/Purchases.nitro";
import type { PurchasesAdapter, PurchasesOptions } from "./types";
export function nativePurchases(options: PurchasesOptions): PurchasesAdapter {
  const native = loadHybrid<Purchases>("Purchases");
  if (native === undefined) throw new Error("nitro-router: purchases needs the native module. Run nitro-ui prepare.");
  native.configure(JSON.stringify(options.products), options.verify !== undefined);
  return {
    products: async (ids) => JSON.parse(await native.products([...ids])),
    buy: async (id) => JSON.parse(await native.buy(id)),
    current: async () => JSON.parse(await native.current()),
    restore: async () => JSON.parse(await native.restore()),
    finish: (id) => native.finish(id),
    manageSubscriptions: () => native.manageSubscriptions(),
    subscribe: (changed) => {
      const subscription = native.addListener(changed);
      return () => subscription.remove();
    },
  };
}
