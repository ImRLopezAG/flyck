import type { ParsedLocation } from "@tanstack/router-core";
import { DEEP_LINK_STATE } from "flyck/kit";
import { redirect } from "flyck";
import type { AppState } from "flyck/kit";
import { biometrics } from "../biometrics";
import type { AnyAuth } from "../createAuth";
import { safeRedirect } from "../requireAuth";
import type { LockHost, LockStatus } from "./createLock";

interface LockRouter {
  state: { location: { pathname: string; href: string; search: Record<string, unknown> } };
  subscribeAppState(listener: (state: AppState) => void): () => void;
  getMatchedRoutes(pathname: string): readonly [unknown, unknown, unknown];
  navigate(options: object): Promise<void>;
}

/** Whether `pathname` is the lock route. The router may add or drop a trailing slash of either. */
const showsLock = (pathname: string, lockRoute: string) => {
  const trim = (path: string) => path.replace(/\/+$/, "");
  return trim(pathname) === trim(lockRoute);
};

const hostOf = (auth: AnyAuth | undefined) => auth?.lock as LockHost | undefined;

/**
 * Feeds the window's app state to the lock and, with a `lockRoute`, moves to it when the app
 * locks and back to the target when it unlocks.
 */
export function connectBiometricLock(router: LockRouter, auth: AnyAuth): () => void {
  const lock = hostOf(auth);
  if (lock === undefined) return () => {};
  const stopAppState = router.subscribeAppState((state) => lock.appState(state));
  let previous: LockStatus = lock.status();
  const stopLock = lock.subscribe((status) => {
    if (status === previous) return;
    previous = status;
    const lockRoute = lock.options.lockRoute;
    if (lockRoute === undefined) return;
    const location = router.state.location;
    if (status === "locked" && !showsLock(location.pathname, lockRoute)) {
      void router
        .navigate({ to: lockRoute, search: { redirect: location.href }, replace: true })
        .then(() => lock.presented());
    } else if (status === "unlocked" && showsLock(location.pathname, lockRoute)) {
      void router.navigate({ href: safeRedirect(router, location.search.redirect), replace: true });
    }
  });
  return () => {
    stopAppState();
    stopLock();
  };
}

/**
 * `__root`'s check before every load while the app is locked: with a `lockRoute`, a redirect to
 * it; with the built-in lock screen, the load waits for the unlock, so no protected screen
 * renders, even under the lock screen.
 */
export async function lockGate(auth: AnyAuth, location: ParsedLocation): Promise<void> {
  const lock = hostOf(auth);
  if (lock === undefined || lock.status() === "unlocked") return;
  const lockRoute = lock.options.lockRoute;
  if (lockRoute === undefined) return lock.whenUnlocked();
  if (showsLock(location.pathname, lockRoute)) return;
  throw redirect({ to: lockRoute, search: { redirect: location.href }, replace: true } as never);
}

/** A route's `biometric` option. */
export type BiometricRouteOption =
  | boolean
  | {
      /** The prompt's text. Defaults to "Confirm it's you". */
      prompt?: string;
      allowDeviceCredential?: boolean;
    };

let resolvedHref: (() => string | undefined) | undefined;

/** Lets a cancelled biometric route return to the screen that was showing. Returns a function that stops. */
export function trackResolvedLocation(router: { state: { resolvedLocation?: { href: string } } }): () => void {
  const read = () => router.state.resolvedLocation?.href;
  resolvedHref = read;
  return () => {
    if (resolvedHref === read) resolvedHref = undefined;
  };
}

interface GateArgs {
  cause?: "preload" | "enter" | "stay";
  preload?: boolean;
  location: { state?: object };
}

/**
 * The check a `biometric: true` route runs on every entry, after its middleware and before its permissions: a deep link
 * or notification tap into it asks too. A cancel returns to the screen that was showing, or to
 * home for a deep link. Reloading the open route does not ask again.
 */
export function biometricGate(options: unknown): ((args: GateArgs) => Promise<void>) | undefined {
  const value = (options as { biometric?: BiometricRouteOption } | undefined)?.biometric;
  if (value === undefined || value === false) return undefined;
  const settings = typeof value === "object" ? value : {};
  return async ({ cause, preload, location }) => {
    if (cause === "stay") return;
    // A preload would run the route's loaders before anyone was asked.
    if (preload === true || cause === "preload") throw new Error("flyck: a biometric route is never preloaded.");
    const result = await biometrics.authenticate({
      prompt: settings.prompt ?? "Confirm it's you",
      allowDeviceCredential: settings.allowDeviceCredential,
    });
    if (result === "success") return;
    const deepLink = (location.state as Record<string, unknown> | undefined)?.[DEEP_LINK_STATE] === true;
    const back = deepLink ? "/" : (resolvedHref?.() ?? "/");
    throw redirect({ href: back, replace: true } as never);
  };
}
