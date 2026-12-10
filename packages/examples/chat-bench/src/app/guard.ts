import { requireAuth } from "@flyck/auth";

/**
 * Every screen but sign-in needs a session. A signed-out navigation, including a deep link or a
 * notification tap, goes to sign-in with its target in `?redirect=` and continues there after.
 */
export const signedIn = requireAuth({ redirectTo: "/sign-in" });
