import { definePurchases } from "nitro-router/purchases";

/** IDs match Purchases.storekit; Play uses the same IDs in a configured test track. */
export const purchaseOptions = definePurchases({
  products: { pro_yearly: "subscription", pro_lifetime: "nonConsumable", coins: "consumable" },
  entitlements: { pro: ["pro_yearly", "pro_lifetime"] },
});

declare module "nitro-router" {
  interface Register {
    purchases: typeof purchaseOptions;
  }
}
