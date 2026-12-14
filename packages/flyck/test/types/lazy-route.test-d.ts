import { expectTypeOf, test } from "vite-plus/test";
import { createFileRoute, createLazyFileRoute, createRootRoute, warmRoute, type AnyFlyck } from "../../src/index";

const rootRoute = createRootRoute();

// What the generated tree declares for a route with a `.lazy` file.
declare module "@tanstack/router-core" {
  interface FileRoutesByPath {
    "/lazy-notes/$id": {
      id: "/lazy-notes/$id";
      path: "/lazy-notes/$id";
      fullPath: "/lazy-notes/$id";
      preLoaderRoute: typeof notesRoute;
      parentRoute: typeof rootRoute;
    };
  }
}

const notesRoute = createFileRoute("/lazy-notes/$id")({ loader: () => 1 });

test("the generated tree's .lazy() call accepts the lazy file's Route", () => {
  const lazyFile = { Route: createLazyFileRoute("/lazy-notes/$id")({ component: () => null }) };
  notesRoute
    .update({ id: "/lazy-notes/$id", path: "/lazy-notes/$id", getParentRoute: () => rootRoute } as any)
    .lazy(() => Promise.resolve(lazyFile).then((d) => d.Route));
});

test("a lazy file holds components only", () => {
  createLazyFileRoute("/lazy-notes/$id")({ pendingComponent: () => null, errorComponent: () => null });
  // @ts-expect-error loaders stay in the route file, which matching runs before screen code
  createLazyFileRoute("/lazy-notes/$id")({ loader: () => 1 });
});

test("warmRoute takes a navigation object or an in-app path", () => {
  expectTypeOf(warmRoute).parameter(1).toEqualTypeOf<object | string>();
  expectTypeOf<AnyFlyck["warmer"]>().not.toBeAny();
});
