import { createMiddleware, redirect } from "nitro-router";

/** The lab's signed-in user. Logging out clears it and invalidates the router. */
export const session: { user: { id: string } | null } = { user: null };

export const authMiddleware = createMiddleware().handler(({ next, location }) => {
  if (session.user === null) throw redirect({ to: "/login", search: { from: location.pathname } } as never);
  return next({ context: { user: session.user } });
});
