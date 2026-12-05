import type { Register } from "../router/register";
import { createMiddleware, type Middleware } from "../middleware/createMiddleware";
import { redirect } from "../middleware/redirect";
import type { AnyAuth, Auth, AuthContext, AuthState } from "./createAuth";

/**
 * The app's user type, from `__root`'s `auth` option, which the generated route tree registers
 * on `Register` (the app never declares it).
 */
export type RegisteredUser = Register extends { auth: Auth<infer TUser, any> } ? TUser : unknown;

/** `context.auth` under `requireAuth`: signed in, so `user` needs no null check. */
export type SignedInContext<TUser> = Extract<AuthState<TUser>, { status: "signedIn" }> & {
  getToken: () => Promise<string | null>;
};

export interface RequireAuthOptions {
  /** Where a signed-out navigation goes, such as `/login`. The original target rides in `?redirect=`. */
  redirectTo: string;
}

/** Nitro UI apps have no web origin; the router resolves hrefs against this one. */
export const APP_ORIGIN = "nitro://app";

interface RouteMatcher {
  /** Router-core's: the matched branch, the raw params and the route found, if any. */
  getMatchedRoutes(pathname: string): readonly [unknown, unknown, unknown];
}

/**
 * `value` when it is an app href that matches a route, otherwise `/`. A `redirect` search param
 * comes from a URL anyone can open, so it must never point at another app or a page outside the
 * route tree.
 */
export function safeRedirect(router: RouteMatcher, value: unknown): string {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value)) return "/";
  let url: URL;
  try {
    url = new URL(value, APP_ORIGIN);
  } catch {
    return "/";
  }
  if (`${url.protocol}//${url.host}` !== APP_ORIGIN) return "/";
  if (router.getMatchedRoutes(url.pathname)[2] === undefined) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Middleware for layouts whose screens need a signed-in user. A signed-out navigation into the
 * layout, including a deep link or a notification tap, redirects to `redirectTo` with the target
 * in `?redirect=`, and the app continues there after sign-in. With the router's
 * `navigationFixes` the redirect resets the stacks, so back reaches no protected screen;
 * without them the protected screens' data is cleared instead.
 */
export function requireAuth<TUser = RegisteredUser>(
  options: RequireAuthOptions,
): Middleware<{ auth: SignedInContext<TUser> }> {
  return createMiddleware().handler(({ context, location, next }) => {
    const auth = (context as { auth?: AuthContext<TUser> }).auth;
    if (auth === undefined) throw new Error("nitro-router: requireAuth needs `auth` on __root (createAuth).");
    if (auth.status !== "signedIn") {
      throw redirect({ to: options.redirectTo, search: { redirect: location.href } } as never);
    }
    return next({ context: { auth: auth as SignedInContext<TUser> } });
  }) as never;
}

interface ConnectableRouter extends RouteMatcher {
  state: { location: { pathname: string; search: Record<string, unknown> } };
  invalidate(): Promise<void>;
  navigate(options: { href: string; replace?: boolean }): Promise<void>;
}

/**
 * Follows the session: sign-out and expiry reload every match, so `requireAuth` redirects away
 * from protected screens. Sign-in continues to the `redirect` the login screen was opened with,
 * or reloads when there is none.
 */
export function connectAuth(router: ConnectableRouter, auth: AnyAuth): () => void {
  return auth.subscribe((state, previous) => {
    const target = router.state.location.search.redirect;
    if (state.status === "signedIn" && previous.status !== "signedIn" && target !== undefined) {
      void router.navigate({ href: safeRedirect(router, target), replace: true });
      return;
    }
    void router.invalidate();
  });
}
