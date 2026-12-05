import { createPurchases, type PurchasesClient } from "./core";
import { nativePurchases } from "./native";
import { purchaseEvent } from "./events";
import type { PurchasesOptions } from "./types";
import { safeRedirect } from "../auth/requireAuth";

let active: PurchasesClient | undefined;
let configuration: PurchasesOptions | undefined;
let references = 0;
/** Whether the store could not load, so a refresh failing the same way says nothing new. */
let storeUnavailable = false;
export function purchasesClient() {
  if (active === undefined) throw new Error("nitro-router: configure purchases on __root first.");
  return active;
}
interface PurchaseRouter {
  state: { location: { pathname: string; search: Record<string, unknown> } };
  getMatchedRoutes(pathname: string): readonly [unknown, unknown, unknown];
  navigate(options: { href: string; replace?: boolean }): Promise<void>;
  invalidate(): Promise<void>;
  subscribeAppState(listener: (state: string) => void): () => void;
}
/** All windows share store ownership; each window keeps its own pending destination. */
export function connectPurchases(router: PurchaseRouter, options: PurchasesOptions) {
  if (active !== undefined && configuration !== options)
    throw new Error("nitro-router: every window must share the same purchases configuration.");
  if (active === undefined) {
    configuration = options;
    active = createPurchases(options, nativePurchases(options), purchaseEvent);
    // No store, as on an emulator without billing, is a state the app handles: it is logged at info level, so it raises no Debug indicator.
    storeUnavailable = false;
    void active.ready.catch((error: unknown) => {
      storeUnavailable = true;
      console.info("nitro-router: could not load store ownership.", error);
    });
  }
  const client = active;
  references++;
  const stopOwnership = client.subscribe(() => {
    const search = router.state.location.search;
    const name = search.purchaseEntitlement;
    if (typeof name === "string" && client.getSnapshot()[name] && typeof search.purchaseRedirect === "string") {
      void router.navigate({ href: safeRedirect(router, search.purchaseRedirect), replace: true });
    } else void router.invalidate();
  });
  const stopState = router.subscribeAppState((state) => {
    if (state === "active")
      void client.refresh().catch((error: unknown) => {
        if (!storeUnavailable) console.warn("nitro-router: could not refresh store ownership.", error);
      });
  });
  return () => {
    stopState();
    stopOwnership();
    if (--references === 0) {
      client.dispose();
      active = undefined;
      configuration = undefined;
    }
  };
}
