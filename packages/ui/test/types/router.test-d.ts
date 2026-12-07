import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute, createRouter, type RegisteredRouter } from "flyck";

// The app the other type tests target: /notes and /notes/$id, registered as the generated tree does.
const root = createRootRoute();
const notes = createRoute({ getParentRoute: () => root, path: "notes" });
const note = createRoute({ getParentRoute: () => root, path: "notes/$id" });
const router = createRouter({ routeTree: root.addChildren([notes, note]) });

declare module "flyck" {
  interface Register {
    router: typeof router;
  }
}

test("the registered router is the one the controls target", () => {
  expectTypeOf<RegisteredRouter>().toEqualTypeOf<typeof router>();
});
