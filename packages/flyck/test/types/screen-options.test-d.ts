import { expectTypeOf, test } from "vite-plus/test";
import { createFileRoute, createRootRoute } from "../../src/index";

const rootRoute = createRootRoute();

// What the generated tree declares: `/_tabs` is a tab bar, `/_tabs/notes` a stack inside it.
declare module "@tanstack/router-core" {
  interface FileRoutesByPath {
    "/_tabs": { id: "/_tabs"; path: ""; fullPath: ""; preLoaderRoute: unknown; parentRoute: typeof rootRoute };
    "/_tabs/notes": {
      id: "/_tabs/notes";
      path: "/notes";
      fullPath: "/notes";
      preLoaderRoute: unknown;
      parentRoute: typeof tabsRoute;
    };
    "/_tabs/notes/$id": {
      id: "/_tabs/notes/$id";
      path: "/$id";
      fullPath: "/notes/$id";
      preLoaderRoute: unknown;
      parentRoute: typeof notesRoute;
    };
  }
}
declare module "../../src/index" {
  interface RouteNavigators {
    "/_tabs": "tabs";
    "/_tabs/notes": "stack";
  }
}

const tabsRoute = createFileRoute("/_tabs")({ navigator: "tabs", screenOptions: { lazy: false } });
const notesRoute = createFileRoute("/_tabs/notes")({
  navigator: "stack",
  // A tab route sets its own badge, in the tab bar's options.
  screen: { title: "Notes", tabBarBadge: 3 },
  screenOptions: { headerTintColor: "orange" },
});

test("a child of a stack layout cannot set tab bar options", () => {
  createFileRoute("/_tabs/notes/$id")({
    // @ts-expect-error tabBarBadge is a tab option, and this screen is in a stack
    screen: { tabBarBadge: 1 },
  });
});

test("a tab route's screen takes tab options; a stack screen takes stack options", () => {
  createFileRoute("/_tabs/notes/$id")({ screen: { title: "Note", headerShown: true } });
  // @ts-expect-error headerShown is not a tab bar option
  createFileRoute("/_tabs/notes")({ screen: { headerShown: false } });
});

test("a screen function receives typed params and loader data that may be pending", () => {
  createFileRoute("/_tabs/notes/$id")({
    loader: () => ({ title: "Loaded" }),
    screen: ({ params, loaderData }) => {
      expectTypeOf(params.id).toEqualTypeOf<string>();
      expectTypeOf(loaderData).toEqualTypeOf<{ title: string } | undefined>();
      return { title: loaderData?.title ?? params.id };
    },
  });
});

test("Route.useScreenOptions accepts its parent navigator's options only", () => {
  const note = createFileRoute("/_tabs/notes/$id")({});
  note.useScreenOptions({ headerRight: () => null, title: "Note" });
  // @ts-expect-error tabBarBadge is a tab option
  note.useScreenOptions({ tabBarBadge: 2 });
});

test("a stack screen can ask for a large title; a tab route cannot", () => {
  createFileRoute("/_tabs/notes/$id")({ screen: { title: "Note", headerLargeTitle: true } });
  // @ts-expect-error headerLargeTitle is a switch
  createFileRoute("/_tabs/notes/$id")({ screen: { headerLargeTitle: "yes" } });
  // @ts-expect-error headerLargeTitle is a stack option, and this route is a tab
  createFileRoute("/_tabs/notes")({ screen: { headerLargeTitle: true } });
});

test("a tab route takes onTabPress; events native does not report are not route options", () => {
  createFileRoute("/_tabs/notes")({
    onTabPress: (event) => {
      expectTypeOf(event.preventDefault).toEqualTypeOf<() => void>();
    },
  });
  // @ts-expect-error native reports no transition events
  createFileRoute("/_tabs/notes/$id")({ onTransitionStart: () => {} });
  // @ts-expect-error native reports no transition events
  createFileRoute("/_tabs/notes/$id")({ onTransitionEnd: () => {} });
  // @ts-expect-error native reports no tab long press
  createFileRoute("/_tabs/notes")({ onTabLongPress: () => {} });
});
