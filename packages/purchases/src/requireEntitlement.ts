import { createMiddleware, redirect } from "flyck";
import { purchasesClient } from "./connect";
import type { EntitlementName } from "./types";

/** How often a guard may retry an unavailable store; a retry can take up to 30 s on Android. */
const RETRY_INTERVAL = 30_000;
const lastRetry = new WeakMap<object, number>();

/** Redirects to the paywall; verified ownership replaces it with the original destination. */
export function requireEntitlement(name: EntitlementName, options: { redirectTo: string; presentation?: "modal" }) {
  return createMiddleware().handler(async ({ location, next }) => {
    const client = purchasesClient();
    // The guard trusts the last definite store answer until its grant expires. A store that cannot be
    // reached keeps that grant; an answer that ownership ended removes it. With no answer since launch,
    // the cached grants are empty and the paywall opens. Start-up or a failed latest refresh is retried,
    // at most once per RETRY_INTERVAL, and only waited for when the cached grants would deny the route.
    await client.ready.catch(() => {});
    const failed = client.lastError() !== undefined;
    if (failed && Date.now() - (lastRetry.get(client) ?? -Infinity) >= RETRY_INTERVAL) {
      lastRetry.set(client, Date.now());
      const retry = client.refresh().catch(() => {});
      if (!client.entitled(name)) await retry;
    }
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
