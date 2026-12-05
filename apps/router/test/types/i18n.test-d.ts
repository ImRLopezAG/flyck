import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute } from "../../src/index";
import { setLocale, useLocale, useT } from "../../src/i18n/index";

// What the generated tree declares when app.json lists nitro-router/plugin/i18n.
declare module "../../src/index" {
  interface Register {
    locales: readonly ["en", "es"];
  }
}

test("locale and setLocale are typed to the configured locales", () => {
  const { locale } = useLocale();
  expectTypeOf(locale).toEqualTypeOf<"en" | "es">();
  void setLocale("es");
  // @ts-expect-error fr is not a configured locale
  void setLocale("fr");
  // @ts-expect-error fr is not a configured locale
  void useT().setLocale("fr");
  expectTypeOf(useT()("Hello {name}", { name: "Ana" })).toEqualTypeOf<string>();
});

test("tab, screen and screenOptions functions receive { t }", () => {
  const root = createRootRoute({
    screenOptions: ({ t }) => ({ title: t("Notes") }),
  });
  createRoute({
    getParentRoute: () => root,
    path: "/",
    screen: (args) => ({ title: args.t("Notes"), headerBackTitle: args.t.id("abc123") }),
  });
});
