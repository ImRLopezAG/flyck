import { expectTypeOf, test } from "vite-plus/test";
import { createFileRoute, createRootRoute, useTabAccessoryPlacement } from "../../src/index";

const rootRoute = createRootRoute();

// What the generated tree declares: `/_dock` is a tab bar, `/_dock/find` one of its tabs.
declare module "@tanstack/router-core" {
  interface FileRoutesByPath {
    "/_dock": { id: "/_dock"; path: ""; fullPath: ""; preLoaderRoute: unknown; parentRoute: typeof rootRoute };
    "/_dock/find": {
      id: "/_dock/find";
      path: "/find";
      fullPath: "/find";
      preLoaderRoute: unknown;
      parentRoute: typeof dockRoute;
    };
  }
}
declare module "../../src/index" {
  interface RouteNavigators {
    "/_dock": "tabs";
    "/_dock/find": "stack";
  }
}

const dockRoute = createFileRoute("/_dock")({ navigator: "tabs" });

test("a tab can be the search tab, hidden, or carry a dot badge", () => {
  createFileRoute("/_dock/find")({ screen: { tabRole: "search", tabHidden: false, tabBarBadge: true } });
  // @ts-expect-error search is the only tab role
  createFileRoute("/_dock/find")({ screen: { tabRole: "compose" } });
  // @ts-expect-error a dot badge is `true`; `false` means no badge, which is leaving it out
  createFileRoute("/_dock/find")({ screen: { tabBarBadge: false } });
});

test("a tabs layout sets the bar's minimise behaviour and label visibility", () => {
  createFileRoute("/_dock")({
    navigator: "tabs",
    screenOptions: { tabBarMinimizeBehavior: "onScrollDown", tabBarLabelVisibility: "selected" },
  });
  // @ts-expect-error minimising follows scrolling, not taps
  createFileRoute("/_dock")({ navigator: "tabs", screenOptions: { tabBarMinimizeBehavior: "onTap" } });
  // @ts-expect-error label visibility has no `hidden`; `unlabeled` hides every label
  createFileRoute("/_dock")({ navigator: "tabs", screenOptions: { tabBarLabelVisibility: "hidden" } });
});

test("the accessory reads its placement", () => {
  expectTypeOf(useTabAccessoryPlacement()).toEqualTypeOf<"inline" | "expanded">();
});
