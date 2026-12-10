import { definePurchases } from "@flyck/purchases";

// Flyck Chat Premium: one monthly subscription. Premium.storekit holds the same product for
// StoreKit testing in Xcode (Run › Options › StoreKit Configuration); Android needs a Play test
// track, so there the sheet shows that the store is unavailable.
export const purchaseOptions = definePurchases({
  products: { premium_monthly: "subscription" },
  entitlements: { premium: ["premium_monthly"] },
});

declare module "flyck" {
  interface Register {
    purchases: typeof purchaseOptions;
  }
}
