import { defineExtension } from "flyck/kit";
import { connectPurchases } from "./connect";
import type { PurchasesOptions } from "./types";

defineExtension({
  name: "@flyck/purchases",
  devtools: { panels: ["Telemetry"] },
  rootOptions: ["purchases"],
  connect(router) {
    const options = (router.routeTree.options as { purchases?: PurchasesOptions }).purchases;
    return options === undefined ? undefined : connectPurchases(router as never, options);
  },
});
