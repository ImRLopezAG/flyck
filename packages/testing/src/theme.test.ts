import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { defineTheme } from "flyck/kit";
import { getTheme, hasTheme, registerTheme, type ThemeHost } from "flyck/kit";

const host: ThemeHost = {
  systemColors: (names) => names.map(() => -1),
  storedColorScheme: () => "system",
  storeColorScheme: () => {},
  setAppearance: () => {},
  colorScheme: () => "dark",
  subscribe: () => () => {},
  isCssColor: () => true,
};

vi.mock("flyck/kit", async (original) => ({
  ...(await original<typeof import("flyck/kit")>()),
  createNativeThemeHost: () => host,
}));
vi.mock("nitro-ui-core", () => ({ Platform: { OS: "android" } }));

const { withTheme } = await import("./theme");

const colors = {
  primary: { ios: "#0000ff", android: "#00ff00" },
  background: "#ffffff",
  card: "#ffffff",
  text: "#000000",
  border: "#cccccc",
  notification: "#ff0000",
};
const theme = defineTheme({ light: colors, dark: colors });

afterEach(() => registerTheme(undefined, "ios", host));

describe("withTheme", () => {
  test("registers the theme for the running platform, as the app entry does", () => {
    const restore = withTheme(theme);
    expect(hasTheme()).toBe(true);
    expect(getTheme()?.colors.primary).toBe("#00ff00");
    restore();
    expect(hasTheme()).toBe(false);
  });

  test("takes another platform to resolve the theme for", () => {
    withTheme(theme, { platform: "ios" });
    expect(getTheme()?.colors.primary).toBe("#0000ff");
  });
});
