import { test } from "vite-plus/test";
import { createFileRoute, createRootRoute } from "../../src/index";

const rootRoute = createRootRoute();

// What the generated tree declares: `/_bar` is a tab bar with a `@nowPlaying` slot, `/_bar/home` a stack inside it.
declare module "@tanstack/router-core" {
  interface FileRoutesByPath {
    "/_bar": { id: "/_bar"; path: ""; fullPath: ""; preLoaderRoute: unknown; parentRoute: typeof rootRoute };
    "/_bar/home": {
      id: "/_bar/home";
      path: "/home";
      fullPath: "/home";
      preLoaderRoute: unknown;
      parentRoute: typeof barRoute;
    };
  }
}
declare module "../../src/index" {
  interface RouteNavigators {
    "/_bar": "tabs";
    "/_bar/home": "stack";
  }
  interface RouteSlots {
    "/_bar": { nowPlaying: "/track" };
  }
}

const barRoute = createFileRoute("/_bar")({ navigator: "tabs", accessory: "nowPlaying" });

test("a tabs layout's accessory names one of its own slots", () => {
  // @ts-expect-error the layout has no slot named sidebar
  createFileRoute("/_bar")({ navigator: "tabs", accessory: "sidebar" });
});

test("only a tabs layout takes an accessory", () => {
  // @ts-expect-error /_bar/home is a stack, which has no tab bar
  createFileRoute("/_bar/home")({ accessory: "nowPlaying" });
});

test("a stack screen can hide the tab bar and its accessory", () => {
  createFileRoute("/_bar/home")({ screenOptions: { tabBarHidden: true } });
  // @ts-expect-error tabBarHidden is a boolean
  createFileRoute("/_bar/home")({ screenOptions: { tabBarHidden: "yes" } });
});
