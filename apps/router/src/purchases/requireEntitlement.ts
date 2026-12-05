import { createMiddleware } from "../middleware/createMiddleware";
import { redirect } from "../middleware/redirect";
import { purchasesClient } from "./connect";
import type { EntitlementName } from "./types";

/** Redirects to the paywall; verified ownership replaces it with the original destination. */
export function requireEntitlement(name: EntitlementName, options: { redirectTo: string; presentation?: "modal" }) {
  return createMiddleware().handler(async ({ location, next }) => {
    const client = purchasesClient();
    await client.ready.catch(() => client.refresh());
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
