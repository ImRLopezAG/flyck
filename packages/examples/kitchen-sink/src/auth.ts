import { createMiddleware, redirect } from "nitro-router";

/** The signed-in user, kept in memory: a cold start is always signed out. */
export const session: { user: { name: string } | null } = { user: null };

/** Sends a signed-out user to the login screen, remembering where they were going. */
export const authMiddleware = createMiddleware().handler(({ next, location }) => {
  if (session.user === null) throw redirect({ to: "/login", search: { from: location.href } } as never);
  return next({ context: { user: session.user } });
});
