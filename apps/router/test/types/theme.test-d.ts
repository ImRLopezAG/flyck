import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute, defineTheme, useTheme } from "../../src/index";

const theme = defineTheme({
  light: {
    primary: { ios: "systemBlue", android: "primary" },
    background: "#ffffff",
    card: "#ffffff",
    text: "#000000",
    border: "#cccccc",
    notification: "#ff0000",
  },
  dark: {
    primary: { ios: "systemBlue", android: "primary" },
    background: "#000000",
    card: "#000000",
    text: "#ffffff",
    border: "#333333",
    notification: "#ff0000",
  },
  tokens: { spacing: { md: 12 } },
});

// What the generated tree declares when the app has a src/theme.ts.
declare module "../../src/index" {
  interface Register {
    theme: typeof theme;
  }
}

test("useTheme().tokens is typed from the registered theme", () => {
  const { tokens, colorScheme, setColorScheme } = useTheme();
  expectTypeOf(tokens.spacing.md).toEqualTypeOf<number>();
  // @ts-expect-error the theme declares no radius token
  void tokens.radius;
  expectTypeOf(colorScheme).toEqualTypeOf<"light" | "dark">();
  setColorScheme("system");
  // @ts-expect-error not a colour scheme choice
  setColorScheme("sepia");
});

test("a colour may be a system colour per platform", () => {
  defineTheme({
    // @ts-expect-error a scheme needs all six colours
    light: { primary: "red" },
    dark: theme.dark,
  });
});

test("route option functions receive the theme", () => {
  const root = createRootRoute({
    screenOptions: ({ theme }) => ({ headerTintColor: theme.colors.primary }),
  });
  createRoute({
    getParentRoute: () => root,
    path: "/",
    screen: ({ theme }) => ({ title: String(theme.tokens.spacing.md) }),
  });
});
