import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute } from "flyck";
import { setLocale, useLocale, useT, type Translator } from "../../src/index";

// What the generated tree declares when app.json lists @flyck/i18n/plugin.
declare module "flyck" {
  interface Register {
    locales: readonly ["en", "es"];
    translator: Translator;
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
    screen: (args) => {
      expectTypeOf(args.t).toEqualTypeOf<Translator>();
      // @ts-expect-error fr is not a configured locale
      void args.t.setLocale("fr");
      return { title: args.t("Notes"), headerBackTitle: args.t.id("abc123") };
    },
  });
});
