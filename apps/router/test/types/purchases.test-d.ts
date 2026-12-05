import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute } from "../../src/index";
import {
  definePurchases,
  purchases,
  requireEntitlement,
  useEntitlements,
  type PurchaseTransaction,
} from "../../src/purchases/index";
const config = definePurchases({
  products: { pro_yearly: "subscription", lifetime: "nonConsumable", coins: "consumable" },
  entitlements: { pro: ["pro_yearly", "lifetime"] },
  async deliver(transaction) {
    expectTypeOf(transaction).toEqualTypeOf<PurchaseTransaction>();
  },
});
declare module "../../src/index" {
  interface Register {
    purchases: typeof config;
  }
}
test("product and entitlement names are checked", () => {
  createRootRoute({ purchases: config });
  expectTypeOf(purchases.buy).parameter(0).toEqualTypeOf<"pro_yearly" | "lifetime" | "coins">();
  expectTypeOf(useEntitlements).returns.toEqualTypeOf<Readonly<{ pro: boolean }>>();
  // @ts-expect-error: unknown product
  void purchases.buy("unknown");
  // @ts-expect-error: unknown entitlement
  requireEntitlement("unknown", { redirectTo: "/paywall" });
  // @ts-expect-error: entitlements reference declared products
  definePurchases({ products: { a: "subscription" }, entitlements: { pro: ["missing"] } });
});
