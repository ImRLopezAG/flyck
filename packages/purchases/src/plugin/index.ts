import type { Plugin } from "rolldown";
import { declareOptionKeys, injectRegistration, type BuildContext } from "flyck/plugin";

/**
 * The `@flyck/purchases/plugin` bundler plugin. It takes no options: products and entitlements
 * are the `__root` route's `purchases` option, from `definePurchases`.
 */
export default function flyckPurchases(context: BuildContext, input?: unknown): Plugin[] {
  if (input !== undefined && (typeof input !== "object" || input === null || Object.keys(input).length > 0)) {
    throw new Error("@flyck/purchases/plugin takes no options; pass them to the `purchases` option on __root.");
  }
  declareOptionKeys(context, "@flyck/purchases", { rootOptions: ["purchases"] });
  return [injectRegistration(context, "@flyck/purchases")];
}
