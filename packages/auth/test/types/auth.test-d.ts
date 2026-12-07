import { expectTypeOf, test } from "vite-plus/test";
import { createFileRoute, createRootRoute } from "flyck";
import type { RootAuth } from "../../src/index";
import { createAuth, requireAuth, type AuthAdapter } from "../../src/index";

interface WorkOSUser {
  id: string;
  orgId: string;
}

declare const adapter: AuthAdapter<WorkOSUser, { screenHint?: "sign-up" }>;
const auth = createAuth(adapter);

const rootRoute = createRootRoute({ auth });

// What the generated route tree's footer declares: `auth` comes from `__root`'s `auth` option.
declare module "flyck" {
  interface Register {
    auth: RootAuth<typeof rootRoute>;
  }
}

declare module "@tanstack/router-core" {
  interface FileRoutesByPath {
    "/_signedIn": {
      id: "/_signedIn";
      path: "";
      fullPath: "";
      preLoaderRoute: unknown;
      parentRoute: typeof rootRoute;
    };
  }
}

test("AE28: under requireAuth, context.auth.user is the adapter's User with no null check", () => {
  createFileRoute("/_signedIn")({
    middleware: [requireAuth({ redirectTo: "/login" })],
    loader: async ({ context }) => {
      expectTypeOf(context.auth.user).toEqualTypeOf<WorkOSUser>();
      expectTypeOf(context.auth.user.orgId).toEqualTypeOf<string>();
      expectTypeOf(context.auth.getToken).returns.resolves.toEqualTypeOf<string | null>();
    },
  });
});

test("auth's state is a union narrowed by status, and signIn takes the adapter's options", () => {
  const state = auth.state();
  if (state.status === "signedIn") expectTypeOf(state.user).toEqualTypeOf<WorkOSUser>();
  else expectTypeOf(state.user).toEqualTypeOf<null>();
  expectTypeOf(auth.signIn).parameter(0).toEqualTypeOf<{ screenHint?: "sign-up" }>();
});

test("__root's auth option takes a createAuth result", () => {
  // @ts-expect-error: an adapter must be wrapped by createAuth first.
  createRootRoute({ auth: adapter });
});

// followups — begin
test("a root route without auth registers no auth", () => {
  const plain = createRootRoute();
  expectTypeOf<RootAuth<typeof plain>>().toEqualTypeOf<undefined>();
  expectTypeOf<RootAuth<typeof rootRoute>>().toEqualTypeOf<typeof auth>();
});
// followups — end
