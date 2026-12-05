import { createMiddleware } from "../middleware/createMiddleware";
import { redirect } from "../middleware/redirect";
import { purchasesClient } from "./connect";
import type { EntitlementName } from "./types";

/** Redirects to the paywall; verified ownership replaces it with the original destination. */
export function requireEntitlement(name: EntitlementName, options: { redirectTo: string; presentation?: "modal" }) {
  return createMiddleware().handler(async ({ location, next }) => {
    const client = purchasesClient();
    // Without an answer from the store, the user is treated as not entitled: the paywall opens.
    await client.ready.catch(() => client.refresh()).catch(() => {});
    if (!Object.hasOwn(client.getSnapshot(), name) || !client.getSnapshot()[name]) {
      throw redirect({
        to: options.redirectTo,
        presentation: options.presentation,
        search: { purchaseRedirect: location.href, purchaseEntitlement: name },
      } as never);
    }
    return next();
  });
}
