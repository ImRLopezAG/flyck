import { expectTypeOf, test } from "vite-plus/test";
import { createFileRoute, createMiddleware, createRootRoute } from "../../src/index";

interface User {
  id: string;
}

const rootRoute = createRootRoute();

declare module "@tanstack/router-core" {
  interface FileRoutesByPath {
    "/_authed": {
      id: "/_authed";
      path: "";
      fullPath: "";
      preLoaderRoute: unknown;
      parentRoute: typeof rootRoute;
    };
  }
}

const authMiddleware = createMiddleware().handler(async ({ next }) => next({ context: { user: { id: "1" } as User } }));
const auditMiddleware = createMiddleware()
  .middleware([authMiddleware])
  .handler(({ context, next }) => {
    expectTypeOf(context.user).toEqualTypeOf<User>();
    return next({ context: { audit: true as const } });
  });

test("context a route's middleware adds is typed in beforeLoad and loader without a null check", () => {
  createFileRoute("/_authed")({
    middleware: [authMiddleware, auditMiddleware],
    beforeLoad: ({ context }) => {
      expectTypeOf(context.user.id).toEqualTypeOf<string>();
      expectTypeOf(context.audit).toEqualTypeOf<true>();
    },
    loader: ({ context }) => context.user.id,
  });
});

test("a route without middleware has no middleware context", () => {
  createFileRoute("/_authed")({
    beforeLoad: ({ context }) => {
      // @ts-expect-error no middleware added a user
      void context.user;
    },
  });
});
