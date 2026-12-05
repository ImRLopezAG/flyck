import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute, useSheet, type SheetDetent } from "../../src/index";

const root = createRootRoute();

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
