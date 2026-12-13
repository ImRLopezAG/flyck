import type { Register } from "flyck";
import { createMiddleware, type Middleware } from "flyck";
import { redirect } from "flyck";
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

export { safeRedirect } from "flyck/kit";
import { safeRedirect } from "flyck/kit";
interface RouteMatcher {
  getMatchedRoutes(pathname: string): readonly [unknown, unknown, unknown];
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
    if (auth === undefined) throw new Error("flyck: requireAuth needs `auth` on __root (createAuth).");
    if (auth.status !== "signedIn") {
      throw redirect({ to: options.redirectTo, search: { redirect: location.href } } as never);
    }
    return next({ context: { auth: auth as SignedInContext<TUser> } });
  }) as never;
}

interface ConnectableRouter extends RouteMatcher {
  state: { location: { href: string; pathname: string; search: Record<string, unknown> } };
  invalidate(): Promise<void>;
  navigate(options: { href: string; replace?: boolean }): Promise<void>;
}

/**
 * Follows the session: sign-out and expiry reload every match, so `requireAuth` redirects away
 * from protected screens. Sign-in continues to the `redirect` the login screen was opened with,
 * or reloads when there is none.
 *
 * The screen the user was on when the session ended is not a target: `requireAuth` puts it in
 * `?redirect=` like a deep link's, but reopening it would reset the stacks to that one screen,
 * such as an account page with no back button. Sign-in after a sign-out goes home instead.
 */
export function connectAuth(router: ConnectableRouter, auth: AnyAuth): () => void {
  let leftAt: string | undefined;
  return auth.subscribe((state, previous) => {
    const target = router.state.location.search.redirect;
    if (state.status === "signedOut" && previous.status === "signedIn") leftAt = router.state.location.href;
    if (state.status === "signedIn" && previous.status !== "signedIn" && target !== undefined) {
      const resumes = target === leftAt;
      leftAt = undefined;
      void router.navigate({ href: resumes ? "/" : safeRedirect(router, target), replace: true });
      return;
    }
    void router.invalidate();
  });
}
