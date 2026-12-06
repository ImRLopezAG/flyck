import { expectTypeOf, test } from "vite-plus/test";
import type { RouteNavigators } from "../../src/index";

// What the generated route tree declares for a `_tabs` layout.
declare module "../../src/index" {
  interface RouteNavigators {
    "/_tabs": "tabs";
  }
}

test("the generated navigator map types each layout's navigator", () => {
  expectTypeOf<RouteNavigators["/_tabs"]>().toEqualTypeOf<"tabs">();
  // @ts-expect-error only layouts with a navigator are in the map
  expectTypeOf<RouteNavigators["/notes"]>();
});
