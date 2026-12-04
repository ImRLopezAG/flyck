import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute, type PlatformVariants, type VariantsAgree } from "../../src/index";

const root = createRootRoute();

// `notes.$id.ios.tsx` parses `id` as a number; `notes.$id.android.tsx` keeps it a string.
const iosNote = createRoute({
  getParentRoute: () => root,
  path: "notes/$id",
  params: { parse: ({ id }: { id: string }) => ({ id: Number(id) }), stringify: ({ id }) => ({ id: `${id}` }) },
});
const androidNote = createRoute({ getParentRoute: () => root, path: "notes/$id" });

// Variants that differ only in component, loader and screen options.
const iosSettings = createRoute({
  getParentRoute: () => root,
  path: "settings",
  loader: () => ({ haptics: true }),
  screen: { title: "Settings", headerLargeTitle: true },
});
const androidSettings = createRoute({
  getParentRoute: () => root,
  path: "settings",
  loader: () => ({ vibration: 1 }),
  screen: { title: "Settings" },
  component: () => null,
});

test("variants with mismatched param types do not agree", () => {
  expectTypeOf<VariantsAgree<typeof iosNote, typeof androidNote>>().not.toEqualTypeOf<true>();
});

test("variants with different components, loaders and screen options agree", () => {
  expectTypeOf<VariantsAgree<typeof iosSettings, typeof androidSettings>>().toEqualTypeOf<true>();
});

// What the generated tree declares for each route with both platform files.
declare module "../../src/index" {
  interface PlatformVariants {
    "/settings": VariantsAgree<typeof iosSettings, typeof androidSettings>;
    // @ts-expect-error the generated tree reports variants that disagree as a type error
    "/notes/$id": VariantsAgree<typeof iosNote, typeof androidNote>;
  }
}

test("the generated check accepts agreeing variants", () => {
  expectTypeOf<PlatformVariants["/settings"]>().toEqualTypeOf<true>();
});
