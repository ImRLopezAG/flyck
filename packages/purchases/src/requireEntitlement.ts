import { createMiddleware, redirect } from "flyck";
import { purchasesClient } from "./connect";
import type { EntitlementName } from "./types";

/** Redirects to the paywall; verified ownership replaces it with the original destination. */
export function requireEntitlement(name: EntitlementName, options: { redirectTo: string; presentation?: "modal" }) {
  return createMiddleware().handler(async ({ location, next }) => {
    const client = purchasesClient();
    // Without a fresh answer from the store, the user is treated as not entitled and the paywall
    // opens: an earlier grant is not trusted once the store stops answering, since it may be revoked.
    // Start-up succeeding says nothing about later refreshes, so a failed latest refresh is retried.
    const retry = () =>
      client.refresh().then(
        () => true,
        () => false,
      );
    const answered = await client.ready.then(() => (client.lastError() === undefined ? true : retry()), retry);
    const snapshot = client.getSnapshot();
    if (!answered || !Object.hasOwn(snapshot, name) || !snapshot[name]) {
      throw redirect({
        to: options.redirectTo,
        presentation: options.presentation,
        search: { purchaseRedirect: location.href, purchaseEntitlement: name },
      } as never);
    }
    return next();
  });
}
