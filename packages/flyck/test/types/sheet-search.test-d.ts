import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute, useSheet, type SheetDetent } from "../../src/index";

const root = createRootRoute();

// followups — begin
const validateNotes = (search: Record<string, unknown>) => ({
  q: typeof search.q === "string" ? search.q : undefined,
  in: search.in === "body" ? ("body" as const) : ("title" as const),
});
const validateFilters = (search: Record<string, unknown>) => ({
  height: search.height === "large" ? ("large" as const) : ("medium" as const),
});
// followups — end

test("a sheet route takes detents, and a stack screen a header search bar", () => {
  createRoute({
    getParentRoute: () => root,
    path: "filters",
    presentation: "sheet",
    sheet: {
      detents: ["medium", "large", 0.25],
      initialDetent: "medium",
      grabber: true,
      cornerRadius: 16,
      dismissible: false,
      backgroundInteraction: "medium",
    },
  });
  createRoute({
    getParentRoute: () => root,
    path: "notes",
    validateSearch: validateNotes,
    screen: {
      title: "Notes",
      headerSearch: {
        param: "q",
        placeholder: ({ t }) => t("Search notes"),
        scopes: { param: "in", items: [{ value: "title", title: "Title" }] },
        hideWhenScrolling: false,
      },
    },
  });
  createRoute({
    getParentRoute: () => root,
    path: "bad",
    // @ts-expect-error a detent is a name or a fraction
    sheet: { detents: ["huge"] },
  });
  createRoute({
    getParentRoute: () => root,
    path: "unbound",
    // @ts-expect-error the search bar needs the param it is bound to
    screen: { headerSearch: { placeholder: "Search" } },
  });
  expectTypeOf(useSheet().detent).toEqualTypeOf<SheetDetent>();
  expectTypeOf(useSheet().setDetent).parameter(0).toEqualTypeOf<SheetDetent>();
});

// followups — begin
test("search-bound params are typed against the route's validated search params, like Link's search", () => {
  createRoute({
    getParentRoute: () => root,
    path: "typed-notes",
    validateSearch: validateNotes,
    screen: { headerSearch: { param: "q", scopes: { param: "in", items: [] } } },
  });
  createRoute({
    getParentRoute: () => root,
    path: "typo",
    validateSearch: validateNotes,
    // @ts-expect-error `query` is not one of the route's search params
    screen: { headerSearch: { param: "query" } },
  });
  createRoute({
    getParentRoute: () => root,
    path: "scope-typo",
    validateSearch: validateNotes,
    // @ts-expect-error the scope param must be one of the route's search params
    screen: { headerSearch: { param: "q", scopes: { param: "scope", items: [] } } },
  });
  createRoute({
    getParentRoute: () => root,
    path: "undeclared",
    // @ts-expect-error a route without validateSearch declares no search params
    screen: { headerSearch: { param: "q" } },
  });
  createRoute({
    getParentRoute: () => root,
    path: "typed-sheet",
    presentation: "sheet",
    validateSearch: validateFilters,
    sheet: { param: "height" },
  });
  createRoute({
    getParentRoute: () => root,
    path: "sheet-off",
    presentation: "sheet",
    sheet: { param: false },
  });
  createRoute({
    getParentRoute: () => root,
    path: "sheet-typo",
    presentation: "sheet",
    validateSearch: validateFilters,
    // @ts-expect-error `detent` is not one of the route's search params
    sheet: { param: "detent" },
  });
});
// followups — end
