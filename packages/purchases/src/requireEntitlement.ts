import { createMiddleware, redirect } from "flyck";
import { purchasesClient } from "./connect";
import type { EntitlementName } from "./types";

/** Redirects to the paywall; verified ownership replaces it with the original destination. */
export function requireEntitlement(name: EntitlementName, options: { redirectTo: string; presentation?: "modal" }) {
  return createMiddleware().handler(async ({ location, next }) => {
    const client = purchasesClient();
    // The guard trusts the last definite store answer until its grant expires. A store that cannot be
    // reached keeps that grant; an answer that ownership ended removes it. With no answer since launch,
    // the cached grants are empty and the paywall opens. Start-up or a failed latest refresh is retried first.
    const retry = () => client.refresh().catch(() => {});
    await client.ready.then(() => (client.lastError() === undefined ? undefined : retry()), retry);
    if (!client.entitled(name)) {
      throw redirect({
        to: options.redirectTo,
        presentation: options.presentation,
        search: { purchaseRedirect: location.href, purchaseEntitlement: name },
      } as never);
    }
    return next();
  });
}
