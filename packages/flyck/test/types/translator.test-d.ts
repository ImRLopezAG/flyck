import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute } from "../../src/index";
import type { SourceTranslator } from "../../src/router/translator";

test("without i18n, the { t } of tab, screen and screenOptions functions is the passthrough", () => {
  const root = createRootRoute({
    screenOptions: ({ t }) => {
      expectTypeOf(t).toEqualTypeOf<SourceTranslator>();
      return { title: t("Notes") };
    },
  });
  createRoute({
    getParentRoute: () => root,
    path: "/",
    screen: ({ t }) => ({ title: t("{count} notes", { count: 2 }), headerBackTitle: t.id("abc123") }),
  });
});
