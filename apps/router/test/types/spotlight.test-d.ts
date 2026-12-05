// search-indexing — begin
import { describe, expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute } from "../../src/index";
import { spotlight, type SearchResult } from "../../src/spotlight/index";

// The registered router (route-api.test-d.ts) has /notes and /notes/$id.
describe("spotlight targets", () => {
  test("a target is typed like a Link's", () => {
    // @ts-expect-error params are required for /notes/$id
    void spotlight.index({ to: "/notes/$id", title: "A note" });
    void spotlight.index({ to: "/notes/$id", params: { id: "42" }, title: "A note", keywords: ["a"] });
    // @ts-expect-error /nope is not a route
    void spotlight.index({ to: "/nope", title: "x" });
    // @ts-expect-error a title is required
    void spotlight.index({ to: "/notes" });
    void spotlight.remove({ to: "/notes/$id", params: { id: "42" } });
    // @ts-expect-error `noteId` is not a param of /notes/$id
    void spotlight.remove({ to: "/notes/$id", params: { noteId: "42" } });
  });

  test("a route's index option is false or a function of its params and loader data", () => {
    const root = createRootRoute({});
    createRoute({ getParentRoute: () => root, path: "a", index: false });
    createRoute({
      getParentRoute: () => root,
      path: "notes/$id",
      loader: () => ({ body: "text" }),
      index: ({ params, loaderData }) => {
        expectTypeOf(params).toHaveProperty("id");
        expectTypeOf(loaderData).toEqualTypeOf<{ body: string } | undefined>();
        return { title: "t", expires: new Date() };
      },
    });
    // @ts-expect-error a title is required
    createRoute({ getParentRoute: () => root, path: "b", index: () => ({}) });
  });

  test("a query resolves to the matching entries", () => {
    expectTypeOf(spotlight.query("milk")).resolves.toEqualTypeOf<SearchResult[]>();
  });
});
// search-indexing — end
